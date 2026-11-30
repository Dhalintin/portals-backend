# Stripe setup for PortaHive

Stripe is integrated into school subscription payments (full, two instalments and annual), parent/student subscription contributions, and school-fee checkout for selected items or all items. Existing Paystack payments still verify against Paystack. Cash and manually reported bank transfers are unchanged. The app does not create an automatically renewing Stripe Billing subscription: each term/annual payment is an explicit Checkout payment.

## 1. Confirm your Stripe account can support this business

- Stripe lists Nigeria through its Paystack extended network. Nigerian registration alone does not imply direct Stripe API or Stripe Connect eligibility. Confirm your actual Stripe merchant country, enabled capabilities and NGN support before going live: https://stripe.com/global and https://docs.stripe.com/currencies.
- Every charge stays in NGN; the backend converts naira to kobo. It does not silently convert prices to USD or add a surcharge.
- Stripe minimum charges depend on settlement currency and conversion. A small contribution such as ₦150/₦300 may fall below your account's minimum. Check this in test mode. If so, use the existing school-collected sponsorship arrangement and remit an aggregated subscription, or select Paystack instead. Do not inflate the student's bill to meet a minimum.
- For school tuition, confirm Stripe Connect supports your platform and the school's country/currency. Missing school payout configuration disables online school-fee checkout; tuition never silently goes to the platform account.

## 2. Backend environment variables

Set these locally and separately in Render → backend service → Environment. Never commit real values or expose secret keys in frontend environment variables.

```dotenv
ONLINE_PAYMENT_PROVIDER=stripe
STRIPE_SECRET_KEY=sk_test_REPLACE_WITH_YOUR_TEST_KEY
STRIPE_PUBLISHABLE_KEY=pk_test_REPLACE_WITH_YOUR_TEST_KEY
STRIPE_WEBHOOK_SECRET=whsec_REPLACE_WITH_THIS_ENDPOINT_SECRET
STRIPE_SCHOOL_ACCOUNTS={}
```

- `STRIPE_SECRET_KEY`: your Stripe platform secret. Keep test and live keys separate.
- `STRIPE_WEBHOOK_SECRET`: REQUIRED. This is the signing secret for the webhook destination below, not your API key. Local Stripe CLI and deployed destinations have different signing secrets.
- `STRIPE_PUBLISHABLE_KEY`: you may keep the value you already added. Hosted Checkout redirects to Stripe, so the current implementation does not need this key or a frontend Stripe SDK.
- `ONLINE_PAYMENT_PROVIDER`: `stripe` selects Stripe for new online checkouts. `paystack` keeps new online checkout on Paystack. If omitted/blank, a configured Stripe secret selects Stripe; otherwise Paystack. No automatic fallback occurs during a failed payment. The chosen provider is stored on each payment so retries and old receipts keep their original provider.
- `STRIPE_SCHOOL_ACCOUNTS`: platform-controlled mapping described in step 4. Leave `{}` if starting with platform subscriptions only.
- Existing `WEB_URL`, `CORS_ORIGINS` and `PORTAL_ROOT_DOMAIN` must match your actual frontend/domain setup; do not use the backend URL as `WEB_URL`.

Stripe checkout is disabled until both the secret key and webhook signing secret are set.

## 3. Add the deployed webhook

In Stripe Dashboard → Workbench → Webhooks → Create an event destination:

1. Choose **Your account**, **Snapshot** payloads, and API version **2026-11-18.endive** (matches the installed Stripe SDK).
2. Select these events:

```text
checkout.session.completed
checkout.session.async_payment_succeeded
checkout.session.async_payment_failed
checkout.session.expired
charge.refunded
charge.dispute.created
```

3. Choose Webhook endpoint and enter:

```text
https://portals-backend-kyaf.onrender.com/api/v1/payments/stripe/webhook
```

Use your current backend URL if the host has changed. This is the backend webhook, not a Vercel URL or a school subdomain. Checkout and destination charges are created on the platform account, so listen to events on your account rather than connected-account direct-charge events.

4. Reveal this destination's `whsec_...` signing secret. Save it as `STRIPE_WEBHOOK_SECRET` on Render, then redeploy/restart the backend.
5. Create a separate destination in live mode when ready, using its own live signing secret and live API key.

Official webhook instructions: https://docs.stripe.com/webhooks.

## 4. Connect each school's fee collection account

PortaHive subscription income belongs to the platform; tuition, PTA, exam and other school fees belong to that school.

1. Enable **Connect** in your Stripe Dashboard.
2. Create/onboard a connected account for the school using Stripe's supported Dashboard/onboarding process. Complete Stripe verification and bank details and enable the capabilities required for card payments and transfers. Verify payouts are enabled before enabling the school in PortaHive.
3. Copy its `acct_...` account ID. Match it to the school's **organization ID**, not its slug, admission number, owner user ID or bank account number. Platform admin school details URLs include the organization ID.
4. Set the JSON mapping on the backend, for example:

```dotenv
STRIPE_SCHOOL_ACCOUNTS={"school-organization-uuid":"acct_SCHOOLACCOUNT","another-school-uuid":"acct_ANOTHERACCOUNT"}
```

5. Restart/redeploy after changing the mapping. Use test connected account IDs with test keys and live connected IDs with live keys.

The backend creates destination charges with `transfer_data.destination` and `on_behalf_of` set to this server-selected school account. No application fee is added. With destination charges Stripe processing fees, refunds and disputes debit the platform balance; the platform must understand that cost before enabling this arrangement. Country/region restrictions still apply. See https://docs.stripe.com/connect/destination-charges.md?platform=web&ui=stripe-hosted.

The school's bank details in PortaHive Settings remain bank-transfer instructions. Updating them does not change Stripe Connect payouts. Stripe verification and account banking are managed through Stripe; this release uses a platform-controlled account mapping, not a self-service Connect onboarding page in PortaHive.

## 5. Install/build and migrate

The Stripe backend SDK is already listed in package.json. No Stripe frontend dependency is needed.

```powershell
npm ci
npx prisma generate
npx prisma migrate deploy
npm run build
```

Run migration deployment against the intended staging database first, and take your normal backup before production migrations. The new migration is `20261121140000_stripe_payments`: it adds the STRIPE payment source and a unique Stripe session ID on subscription payments. It does not delete existing payments. Do not use `prisma migrate dev`, `db push` or a reset against production.

Deploy frontend and backend updates together. Apply migrations before serving the new backend. On Render keep migration deployment in your existing release/pre-deploy workflow rather than running a reset or migrating separately on every web request.

`npm run release:check` checks required Stripe environment configuration without printing secrets; it does not prove account/currency/payout eligibility.

## 6. Local test mode

Install and authenticate the official Stripe CLI: https://docs.stripe.com/stripe-cli.

```powershell
stripe login
stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,charge.refunded,charge.dispute.created --forward-to localhost:4000/api/v1/payments/stripe/webhook
```

Copy the CLI's printed signing secret into your local `STRIPE_WEBHOOK_SECRET`, then restart your local backend. Keep the listener running. Use your normal local frontend and backend; school subdomains such as `school-slug.localhost` use their own allowed callback origins.

Start an actual payment through PortaHive, then pay on the Stripe-hosted page using a Stripe test card such as `4242 4242 4242 4242`, a future expiry and any valid-format CVC. Never use a real card in this test. Test-card reference: https://docs.stripe.com/testing.

Check all of these:

- School owner subscription: correct term total, instalment amount, confirmed history and printable receipt.
- Annual payment: all three term bills and discount are updated once.
- Parent/student contribution: credited to that child and the platform, not tuition.
- School fees: selected bill items only; correct school connected account; receipts and outstanding balances update after server confirmation.
- Close the checkout window after paying: the webhook must still update the bill.
- Repeat webhook delivery: no duplicate payment, receipt or allocation.
- Cancel/expire checkout: no credit or receipt is created. Check the saved attempt before paying again.
- Disconnect the network: a new payment is not queued offline. Previously fetched bills/history/receipts keep their normal offline cache behavior.
- Test refund/dispute handling as described below before enabling live payments.

A generic `stripe trigger checkout.session.completed` event is not a real PortaHive bill and is intentionally ignored. Use checkout created by the app for end-to-end tests.

## 7. Refunds and disputes

This release does not add a refund button to PortaHive. Issue refunds through Stripe with the necessary platform authorization. For destination charges, use Stripe's **reverse transfer** option where appropriate so transferred tuition is returned from the connected school account; otherwise the platform funds the refund. See https://docs.stripe.com/connect/destination-charges.md?platform=web&ui=stripe-hosted.

Verified full refunds and newly opened disputes reverse the payment in PortaHive. School-fee allocations are reversed and receipts voided; subscription allocations stop granting term access, and annual discount flags are recalculated. Repeated events do not reverse a payment twice. Previously downloaded offline records can remain stale until the device reconnects.

**Partial refunds need manual reconciliation.** The backend records `PARTIAL_REFUND_REQUIRES_RECONCILIATION` in the platform audit log, but does not guess which fee items to reopen or partially reverse a subscription allocation. Do not issue a partial refund without arranging that accounting review. A won dispute is not automatically re-credited; confirm the final Stripe outcome and reconcile it before restoring credit. These are explicit limitations, not an automated partial-refund workflow.

## 8. Switching back and common issues

- To send NEW online payments to Paystack, set `ONLINE_PAYMENT_PROVIDER=paystack`; retain Stripe keys/webhook endpoint for existing Stripe payments, refunds and disputes. Existing Paystack subaccount configuration still applies.
- Keep existing Paystack webhook destinations active for outstanding Paystack checkouts.
- Online option unavailable: check the API key and webhook secret. For tuition also check the school's Connect account mapping.
- Checkout rejected: inspect Stripe Dashboard request logs for key mode, country/currency eligibility, Connect capabilities, minimum/maximum charge limits and account restrictions. Never paste secret keys into support messages.
- Paid in Stripe but pending in PortaHive: inspect the webhook destination delivery attempts; confirm the exact backend URL, Snapshot/API version and matching signing secret. Retry failed webhook delivery after fixing configuration, or use Check payment from payment history.
- Wrong amount/currency/school/session: verification rejects the payment and leaves the bill uncredited; investigate instead of manually approving a mismatched online payment.
