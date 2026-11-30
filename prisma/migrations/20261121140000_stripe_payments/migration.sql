ALTER TYPE "PaymentSource" ADD VALUE IF NOT EXISTS 'STRIPE';
ALTER TABLE "BillingPayment" ADD COLUMN "providerSessionId" TEXT;
CREATE UNIQUE INDEX "BillingPayment_providerSessionId_key" ON "BillingPayment"("providerSessionId");
