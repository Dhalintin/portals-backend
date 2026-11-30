"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripeWebhook = void 0;
exports.handleStripeWebhook = handleStripeWebhook;
const stripe_1 = require("./stripe");
const prisma_1 = require("./prisma");
const errors_1 = require("./errors");
const schoolTransaction_1 = require("./schoolTransaction");
const fees_service_1 = require("../features/fees/fees.service");
const termBilling_1 = require("../features/subscriptions/termBilling");
async function handleStripeWebhook(raw, signature) {
    const event = (0, stripe_1.stripeEvent)(raw, signature);
    if (event.livemode !== /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? ''))
        throw new errors_1.AppError(400, 'PAYMENT_MISMATCH', 'Stripe event mode does not match the configured account.');
    if (['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired'].includes(event.type)) {
        const session = event.data.object, reference = session.client_reference_id;
        if (!reference)
            return { ignored: true };
        if (session.metadata?.kind === 'PLATFORM_SUBSCRIPTION') {
            const payment = await prisma_1.prisma.billingPayment.findUnique({ where: { reference } });
            if (!payment || payment.channel !== 'STRIPE')
                return { ignored: true };
            return (0, termBilling_1.verifyBillingPayment)(reference, session.id);
        }
        if (session.metadata?.kind === 'SCHOOL_FEES')
            return fees_service_1.feesService.finalizePaystackPayment(reference, { id: session.id }, undefined, 'STRIPE');
        return { ignored: true };
    }
    if (event.type === 'charge.refunded' || event.type === 'charge.dispute.created') {
        const object = event.data.object;
        const disputeCharge = object.charge;
        const chargeId = event.type === 'charge.refunded' ? object.id : (typeof disputeCharge === 'string' ? disputeCharge : disputeCharge?.id);
        if (!chargeId)
            return { ignored: true };
        const charge = await stripe_1.stripeGateway.client().charges.retrieve(chargeId), meta = charge.metadata, reference = meta.reference;
        if (!reference || charge.currency !== 'ngn')
            return { ignored: true };
        const full = charge.refunded || charge.disputed;
        if (!full && charge.amount_refunded === 0)
            return { ignored: true };
        const billing = meta.kind === 'PLATFORM_SUBSCRIPTION' ? await prisma_1.prisma.billingPayment.findUnique({ where: { reference } }) : null;
        const payment = meta.kind === 'SCHOOL_FEES' ? await prisma_1.prisma.payment.findFirst({ where: { providerReference: reference, source: 'STRIPE' } }) : null;
        const known = billing ?? payment;
        if (!known)
            return { ignored: true };
        if (meta.organizationId !== known.organizationId || meta.paymentId !== known.id || charge.amount !== known.amountNgn * 100 || (billing && billing.channel !== 'STRIPE'))
            throw new errors_1.AppError(409, 'PAYMENT_MISMATCH', 'Stripe reversal does not match the saved payment.');
        const reason = charge.disputed ? 'Stripe charge disputed' : 'Stripe charge fully refunded';
        if (full)
            return billing ? (0, termBilling_1.reverseStripeBillingPayment)(reference, reason) : fees_service_1.feesService.reverseStripePayment(payment.organizationId, payment.id, reason);
        // A partial refund needs an explicit item allocation decision; never silently void the whole bill.
        return (0, schoolTransaction_1.schoolTransaction)(known.organizationId, async (tx) => {
            const recorded = await tx.auditLog.findFirst({ where: { organizationId: known.organizationId, entity: 'StripeReconciliation', entityId: event.id } });
            if (!recorded)
                await tx.auditLog.create({ data: { organizationId: known.organizationId, action: 'SETTINGS_CHANGED', entity: 'StripeReconciliation', entityId: event.id, metadata: { operation: 'PARTIAL_REFUND_REQUIRES_RECONCILIATION', paymentId: known.id, reference, refundedKobo: charge.amount_refunded } } });
            return { status: 'requires_reconciliation' };
        });
    }
    return { ignored: true };
}
const stripeWebhook = async (req, res, next) => {
    try {
        if (!Buffer.isBuffer(req.body))
            throw new errors_1.AppError(400, 'INVALID_WEBHOOK_BODY', 'Expected the original Stripe request bytes.');
        res.status(200).json({ success: true, data: await handleStripeWebhook(req.body, req.get('stripe-signature')) });
    }
    catch (error) {
        next(error);
    }
};
exports.stripeWebhook = stripeWebhook;
