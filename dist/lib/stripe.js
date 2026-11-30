"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.stripeGateway = void 0;
exports.onlineProvider = onlineProvider;
exports.stripeReady = stripeReady;
exports.onlinePaymentsReady = onlinePaymentsReady;
exports.stripeSchoolAccount = stripeSchoolAccount;
exports.stripeClient = stripeClient;
exports.initializeStripeCheckout = initializeStripeCheckout;
exports.verifyStripeCheckout = verifyStripeCheckout;
exports.stripeEvent = stripeEvent;
const stripe_1 = __importDefault(require("stripe"));
const errors_1 = require("./errors");
const portalDomain_1 = require("./portalDomain");
function onlineProvider() {
    const value = process.env.ONLINE_PAYMENT_PROVIDER?.trim().toUpperCase();
    if (value && value !== 'PAYSTACK' && value !== 'STRIPE')
        throw new errors_1.AppError(503, 'PAYMENTS_UNAVAILABLE', 'ONLINE_PAYMENT_PROVIDER must be stripe or paystack.');
    return value || (process.env.STRIPE_SECRET_KEY ? 'STRIPE' : 'PAYSTACK');
}
function stripeReady() { return !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_WEBHOOK_SECRET; }
function onlinePaymentsReady() { return onlineProvider() === 'STRIPE' ? stripeReady() : !!process.env.PAYSTACK_SECRET_KEY; }
function stripeSchoolAccount(organizationId) {
    try {
        const id = JSON.parse(process.env.STRIPE_SCHOOL_ACCOUNTS || '{}')[organizationId];
        return typeof id === 'string' && /^acct_[a-zA-Z0-9]+$/.test(id) ? id : null;
    }
    catch {
        return null;
    }
}
function stripeClient() {
    if (!process.env.STRIPE_SECRET_KEY)
        throw new errors_1.AppError(503, 'PAYMENTS_UNAVAILABLE', 'Stripe is not configured.');
    return new stripe_1.default(process.env.STRIPE_SECRET_KEY, { timeout: 15000, maxNetworkRetries: 2 });
}
exports.stripeGateway = { client: stripeClient };
async function initializeStripeCheckout(input) {
    if (!stripeReady())
        throw new errors_1.AppError(503, 'PAYMENTS_UNAVAILABLE', 'Configure STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET before accepting Stripe payments.');
    if (!Number.isSafeInteger(input.amountKobo) || input.amountKobo <= 0)
        throw new errors_1.AppError(400, 'INVALID_AMOUNT', 'Use a positive whole payment amount.');
    const callback = new URL(input.callbackUrl);
    if (!(0, portalDomain_1.allowedPortalOrigin)(callback.origin))
        throw new errors_1.AppError(400, 'INVALID_CALLBACK', 'Use an allowed portal return address.');
    if (input.kind === 'SCHOOL_FEES' && !input.account)
        throw new errors_1.AppError(503, 'PAYMENTS_UNAVAILABLE', 'Stripe payments are not connected to this school. Contact the school office.');
    callback.searchParams.set('reference', input.reference);
    const cancel = new URL(input.callbackUrl);
    cancel.searchParams.set('payment', 'cancelled');
    const metadata = { reference: input.reference, organizationId: input.organizationId, paymentId: input.paymentId, kind: input.kind };
    try {
        const session = await exports.stripeGateway.client().checkout.sessions.create({ mode: 'payment', allowed_payment_method_types: ['card'], client_reference_id: input.reference, customer_email: input.email,
            line_items: [{ quantity: 1, price_data: { currency: 'ngn', unit_amount: input.amountKobo, product_data: { name: input.kind === 'SCHOOL_FEES' ? 'School fees' : 'PortaHive term subscription' } } }],
            success_url: callback.href, cancel_url: cancel.href, metadata,
            payment_intent_data: { metadata, ...(input.account ? { on_behalf_of: input.account, transfer_data: { destination: input.account } } : {}) },
        }, { idempotencyKey: 'portahive-checkout:' + input.reference });
        if (!session.url)
            throw new errors_1.AppError(502, 'STRIPE_ERROR', 'Stripe did not return a checkout address.');
        return { authorization_url: session.url, access_code: session.id, reference: input.reference };
    }
    catch (error) {
        if (error instanceof errors_1.AppError)
            throw error;
        throw new errors_1.AppError(502, 'STRIPE_ERROR', 'Stripe could not open checkout. Check the Stripe account, currency and minimum charge amount, then retry this saved payment.');
    }
}
async function verifyStripeCheckout(sessionId, expected) {
    if (!/^cs_[a-zA-Z0-9_]+$/.test(sessionId))
        throw new errors_1.AppError(409, 'PAYMENT_MISMATCH', 'The saved Stripe session is missing or invalid. Retry the saved checkout.');
    const session = await exports.stripeGateway.client().checkout.sessions.retrieve(sessionId, { expand: ['payment_intent.latest_charge'] });
    if (session.client_reference_id !== expected.reference || Object.entries({ reference: expected.reference, organizationId: expected.organizationId, paymentId: expected.paymentId, kind: expected.kind }).some(([key, value]) => session.metadata?.[key] !== value))
        throw new errors_1.AppError(409, 'PAYMENT_MISMATCH', 'Stripe payment does not match this school or payment.');
    const intent = session.payment_intent;
    const destination = intent && typeof intent === 'object' ? intent.transfer_data?.destination : undefined;
    const destinationId = typeof destination === 'string' ? destination : destination?.id;
    if (session.mode !== 'payment' || session.currency !== 'ngn' || session.livemode !== /^(sk|rk)_live_/.test(process.env.STRIPE_SECRET_KEY ?? ''))
        throw new errors_1.AppError(409, 'PAYMENT_MISMATCH', 'Stripe mode or currency does not match.');
    if (session.payment_status !== 'paid')
        return { status: session.status === 'expired' ? 'abandoned' : 'pending', amount: session.amount_total ?? 0, currency: 'NGN', reference: expected.reference };
    if (!intent || typeof intent !== 'object' || intent.status !== 'succeeded' || intent.amount_received !== session.amount_total || intent.currency !== 'ngn' || destinationId !== expected.account)
        throw new errors_1.AppError(409, 'PAYMENT_MISMATCH', 'Stripe settlement does not match this payment.');
    const charge = intent.latest_charge;
    if (charge && typeof charge === 'object' && (charge.disputed || charge.amount_refunded > 0))
        return { status: charge.disputed || charge.refunded ? 'reversed' : 'pending', amount: session.amount_total ?? 0, currency: 'NGN', reference: expected.reference };
    return { status: 'success', amount: session.amount_total ?? 0, currency: 'NGN', reference: expected.reference, paid_at: new Date((charge && typeof charge === 'object' ? charge.created : intent.created) * 1000).toISOString() };
}
function stripeEvent(raw, signature) {
    if (!signature || !process.env.STRIPE_WEBHOOK_SECRET)
        throw new errors_1.AppError(400, 'INVALID_SIGNATURE', 'Stripe signature or webhook configuration is missing.');
    try {
        return exports.stripeGateway.client().webhooks.constructEvent(raw, signature, process.env.STRIPE_WEBHOOK_SECRET);
    }
    catch {
        throw new errors_1.AppError(400, 'INVALID_SIGNATURE', 'Invalid or expired Stripe signature.');
    }
}
