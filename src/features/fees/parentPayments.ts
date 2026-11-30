import {onlineProvider,onlinePaymentsReady,stripeSchoolAccount,type OnlineProvider} from '../../lib/stripe';
import {allowedPortalOrigin} from "../../lib/portalDomain";
import {parentPaymentSubaccount} from "./paymentConfig";
export {parentPaymentSubaccount} from "./paymentConfig";
import { z } from 'zod';
import { prisma } from '../../lib/prisma';
import { AppError } from '../../lib/errors';
import { assertParentChildAccess } from '../../auth/resourceAccess';
import type { AuthContext } from '../../auth/types';
import { feesService } from './fees.service';
import { itemBalances, type ItemAmount } from './itemBalances';

export const parentCheckoutSchema = z.object({
  studentId: z.string().uuid(), idempotencyKey: z.string().uuid(),
  itemIds: z.array(z.string().uuid()).min(1).max(300),
  callbackOrigin: z.string().url(),
}).strict().refine(input => new Set(input.itemIds).size === input.itemIds.length, 'Select each item only once');

export async function startParentCheckout(auth: AuthContext, body: unknown) {
  const input = parentCheckoutSchema.parse(body), organizationId = auth.schoolId!;
  if (!['PARENT','STUDENT'].includes(auth.orgRole??'')) throw new AppError(403, 'FORBIDDEN', 'Parent access required');
  await assertParentChildAccess(auth, input.studentId);
  const provider=onlineProvider(),subaccount=parentPaymentSubaccount(organizationId);
  const origin = new URL(input.callbackOrigin).origin;
  if (!allowedPortalOrigin(input.callbackOrigin)) throw new AppError(400, 'INVALID_CALLBACK', 'Return address is not allowed');
  const user = await prisma.user.findFirst({ where: { id: auth.userId, isActive: true }, select: { email: true } });
  if (!user) throw new AppError(403, 'FORBIDDEN', 'Active account required');
  const studentPayer=auth.orgRole==='STUDENT'?await prisma.student.findFirst({where:{id:input.studentId,userId:auth.userId,organizationId,isActive:true},select:{contactEmail:true}}):null;
  const payerEmail=studentPayer?.contactEmail??user.email;
  if(auth.orgRole==='STUDENT'&&!studentPayer?.contactEmail)throw new AppError(400,'CHECKOUT_EMAIL_REQUIRED','Add a payment-receipt email in your student settings before paying.');
  const returnPath=auth.orgRole==='STUDENT'?'/student/fees':'/parent/fees';
  // Retry the original request even when a webhook has already changed the balances.
  const selectionHash = JSON.stringify({ studentId: input.studentId, itemIds: [...input.itemIds].sort() });
  const previous = await prisma.payment.findUnique({ where: { organizationId_idempotencyKey: { organizationId, idempotencyKey: input.idempotencyKey } } });
  if (previous) {
    const payload = previous.providerPayload as any;
    if (previous.recordedById !== auth.userId || payload?.selectionHash !== selectionHash) throw new AppError(409, 'IDEMPOTENCY_CONFLICT', 'This payment attempt belongs to another selection');
    if (previous.status === 'PENDING' && !payload?.checkout) {
      // A provider/network failure must not strand the original attempt or create a new charge reference.
      return feesService.initializeOnlinePayment(organizationId, {
        provider:previous.source as OnlineProvider,amountNgn: previous.amountNgn, email: payerEmail, idempotencyKey: input.idempotencyKey,
        callbackUrl: origin + returnPath, subaccount: payload?.subaccount ?? subaccount, metadata: payload,
      }, auth.userId);
    }
    return { reference: previous.providerReference!, authorizationUrl: previous.status === 'PENDING' ? payload?.checkout?.authorization_url : undefined, paymentId: previous.id };
  }
  if(provider==='STRIPE'?(!onlinePaymentsReady()||!stripeSchoolAccount(organizationId)):!subaccount)throw new AppError(503,'PAYMENTS_UNAVAILABLE','Online payment is not configured for this school. Use the school bank details or contact the office.');
  const invoices = await prisma.invoice.findMany({
    where: { organizationId, studentId: input.studentId, status: { notIn: ['CANCELLED', 'DRAFT'] }, outstandingNgn: { gt: 0 }, items: { some: { id: { in: input.itemIds } } } },
    include: { items: true, allocations: { where: { reversedAt: null, payment: { status: 'SUCCESSFUL' } } } },
  });
  const selected = invoices.flatMap(invoice => itemBalances(invoice).filter(item => input.itemIds.includes(item.id)));
  if (selected.length !== input.itemIds.length || selected.some(item => item.outstandingNgn <= 0)) throw new AppError(409, 'BILLS_CHANGED', 'Some selected items have been paid or changed. Refresh the bills.');
  const itemSelections: Record<string, ItemAmount[]> = {};
  for (const invoice of invoices) itemSelections[invoice.id] = itemBalances(invoice).filter(item => input.itemIds.includes(item.id)).map(item => ({ invoiceItemId: item.id, description: item.description, amountNgn: item.outstandingNgn }));
  const amountNgn = selected.reduce((sum, item) => sum + item.outstandingNgn, 0);
  if (!Number.isSafeInteger(amountNgn) || amountNgn > 2147483647) throw new AppError(400, 'INVALID_AMOUNT', 'Select fewer items for one payment');
  return feesService.initializeOnlinePayment(organizationId, {
    provider,amountNgn, email: payerEmail,
    studentId: input.studentId, invoiceIds: invoices.map(invoice => invoice.id),
    callbackUrl: origin + returnPath, subaccount:subaccount??undefined, idempotencyKey: input.idempotencyKey,
    metadata: { itemSelections, selectionHash, parentUserId: auth.userId },
  }, auth.userId);
}

export async function parentPaymentStatus(auth: AuthContext, reference: string) {
  if (!['PARENT','STUDENT'].includes(auth.orgRole??'')) throw new AppError(403, 'FORBIDDEN', 'Parent access required');
  const payment = await prisma.payment.findFirst({ where: { organizationId: auth.schoolId!, source:{in:['PAYSTACK','STRIPE']}, providerReference: reference, recordedById: auth.userId } });
  const studentId = (payment?.providerPayload as any)?.studentId;
  if (!payment || typeof studentId !== 'string') throw new AppError(404, 'NOT_FOUND', 'Payment not found');
  await assertParentChildAccess(auth, studentId);
  const result = await feesService.verifyAndFinalize(auth.schoolId!, reference, auth.userId);
  return { ...result, studentId, reference };
}

export async function parentReceipt(auth: AuthContext, id: string) {
  if (!['PARENT','STUDENT'].includes(auth.orgRole??'')) throw new AppError(403, 'FORBIDDEN', 'Parent access required');
  const receipt = await prisma.receipt.findFirst({ where: { id, organizationId: auth.schoolId! }, include: { payment: true, invoice: { include: { student: true, items: true, term: { include: { session: true } } } }, organization: { select: { name: true } } } });
  const studentId = receipt?.invoice?.studentId ?? (receipt?.payment.providerPayload as any)?.studentId;
  if (!receipt || !studentId) throw new AppError(404, 'NOT_FOUND', 'Receipt not found');
  await assertParentChildAccess(auth, studentId);
  const student = receipt.invoice?.student ?? await prisma.student.findFirst({ where: { id: studentId, organizationId: auth.schoolId! } });
  return { id: receipt.id, receiptNumber: receipt.receiptNumber, amountNgn: receipt.amountNgn, issuedAt: receipt.issuedAt, voidedAt: receipt.voidedAt,
    items: receipt.items, schoolName: receipt.organization.name,
    student: student && { firstName: student.firstName, lastName: student.lastName, admissionNumber: student.admissionNumber },
    payment: { method: receipt.payment.method, reference: receipt.payment.providerReference ?? receipt.payment.id, status: receipt.payment.status },
    invoice: receipt.invoice && { invoiceNumber: receipt.invoice.invoiceNumber, outstandingNgn: receipt.invoice.outstandingNgn, term: receipt.invoice.term },
  };
}
