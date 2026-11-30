import type {RequestHandler} from 'express';
import Stripe from 'stripe';
import {stripeGateway,stripeEvent} from './stripe';
import {prisma} from './prisma';
import {AppError} from './errors';
import {schoolTransaction} from './schoolTransaction';
import {feesService} from '../features/fees/fees.service';
import {verifyBillingPayment,reverseStripeBillingPayment} from '../features/subscriptions/termBilling';

export async function handleStripeWebhook(raw:Buffer,signature:string|undefined){
 const event=stripeEvent(raw,signature);
 if(event.livemode!==/^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY??''))throw new AppError(400,'PAYMENT_MISMATCH','Stripe event mode does not match the configured account.');
 if(['checkout.session.completed','checkout.session.async_payment_succeeded','checkout.session.async_payment_failed','checkout.session.expired'].includes(event.type)){
  const session=event.data.object as Stripe.Checkout.Session,reference=session.client_reference_id;
  if(!reference)return {ignored:true};
  if(session.metadata?.kind==='PLATFORM_SUBSCRIPTION'){
   const payment=await prisma.billingPayment.findUnique({where:{reference}});
   if(!payment||payment.channel!=='STRIPE')return {ignored:true};
   return verifyBillingPayment(reference,session.id);
  }
  if(session.metadata?.kind==='SCHOOL_FEES')return feesService.finalizePaystackPayment(reference,{id:session.id},undefined,'STRIPE');
  return {ignored:true};
 }
 if(event.type==='charge.refunded'||event.type==='charge.dispute.created'){
  const object=event.data.object as Stripe.Charge|Stripe.Dispute;
  const disputeCharge=(object as Stripe.Dispute).charge;
  const chargeId=event.type==='charge.refunded'?object.id:(typeof disputeCharge==='string'?disputeCharge:disputeCharge?.id);
  if(!chargeId)return {ignored:true};
  const charge=await stripeGateway.client().charges.retrieve(chargeId),meta=charge.metadata,reference=meta.reference;
  if(!reference||charge.currency!=='ngn')return {ignored:true};
  const full=charge.refunded||charge.disputed;
  if(!full&&charge.amount_refunded===0)return {ignored:true};
  const billing=meta.kind==='PLATFORM_SUBSCRIPTION'?await prisma.billingPayment.findUnique({where:{reference}}):null;
  const payment=meta.kind==='SCHOOL_FEES'?await prisma.payment.findFirst({where:{providerReference:reference,source:'STRIPE'}}):null;
  const known=billing??payment;
  if(!known)return {ignored:true};
  if(meta.organizationId!==known.organizationId||meta.paymentId!==known.id||charge.amount!==known.amountNgn*100||(billing&&billing.channel!=='STRIPE'))throw new AppError(409,'PAYMENT_MISMATCH','Stripe reversal does not match the saved payment.');
  const reason=charge.disputed?'Stripe charge disputed':'Stripe charge fully refunded';
  if(full)return billing?reverseStripeBillingPayment(reference,reason):feesService.reverseStripePayment(payment!.organizationId,payment!.id,reason);
  // A partial refund needs an explicit item allocation decision; never silently void the whole bill.
  return schoolTransaction(known.organizationId,async tx=>{
   const recorded=await tx.auditLog.findFirst({where:{organizationId:known.organizationId,entity:'StripeReconciliation',entityId:event.id}});
   if(!recorded)await tx.auditLog.create({data:{organizationId:known.organizationId,action:'SETTINGS_CHANGED',entity:'StripeReconciliation',entityId:event.id,metadata:{operation:'PARTIAL_REFUND_REQUIRES_RECONCILIATION',paymentId:known.id,reference,refundedKobo:charge.amount_refunded}}});
   return {status:'requires_reconciliation'};
  });
 }
 return {ignored:true};
}
export const stripeWebhook:RequestHandler=async(req,res,next)=>{
 try {if(!Buffer.isBuffer(req.body))throw new AppError(400,'INVALID_WEBHOOK_BODY','Expected the original Stripe request bytes.');res.status(200).json({success:true,data:await handleStripeWebhook(req.body,req.get('stripe-signature'))});}catch(error){next(error);}
};
