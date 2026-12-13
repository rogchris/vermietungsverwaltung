ALTER TABLE "Payment" ADD COLUMN "bankImportKey" TEXT;
CREATE UNIQUE INDEX "Payment_bankImportKey_key" ON "Payment"("bankImportKey");
