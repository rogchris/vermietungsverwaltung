-- AlterEnum
ALTER TYPE "ReportType" ADD VALUE 'VALUATION';

-- AlterTable
ALTER TABLE "Property" ADD COLUMN     "buildingCondition" TEXT,
ADD COLUMN     "heatingType" TEXT,
ADD COLUMN     "purchaseFees" DECIMAL(16,2);

-- AlterTable
ALTER TABLE "ReportJob" ADD COLUMN     "valuationSnapshot" JSONB;

-- CreateTable
CREATE TABLE "InvestmentDecision" (
    "id" TEXT NOT NULL,
    "expenseId" TEXT NOT NULL,
    "amount" DECIMAL(16,2),
    "rule" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InvestmentDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Valuation" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "on" DATE NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "manual" BOOLEAN NOT NULL,
    "source" TEXT NOT NULL,
    "basisId" TEXT,
    "evidence" JSONB,
    "retired" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Valuation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PriceCache" (
    "key" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PriceCache_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "InvestmentDecision_expenseId_createdAt_idx" ON "InvestmentDecision"("expenseId", "createdAt");

-- CreateIndex
CREATE INDEX "Valuation_propertyId_on_idx" ON "Valuation"("propertyId", "on");

-- AddForeignKey
ALTER TABLE "InvestmentDecision" ADD CONSTRAINT "InvestmentDecision_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Valuation" ADD CONSTRAINT "Valuation_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX valuation_current ON "Valuation" ("propertyId","on") WHERE retired IS NULL;
ALTER TABLE "Valuation" ADD CHECK (amount > 0 AND (retired IS NULL OR retired IN ('REPLACED','WITHDRAWN','INVALID')));
ALTER TABLE "Property" ADD CHECK ("purchaseFees" >= 0);
CREATE FUNCTION check_investment_amount() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW.amount < 0 OR NEW.amount > (SELECT amount FROM "Expense" WHERE id=NEW."expenseId") THEN RAISE EXCEPTION 'Invalid investment'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER investment_amount BEFORE INSERT OR UPDATE ON "InvestmentDecision" FOR EACH ROW EXECUTE FUNCTION check_investment_amount();
CREATE FUNCTION protect_valuation_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD."valuationSnapshot" IS DISTINCT FROM NEW."valuationSnapshot" THEN RAISE EXCEPTION 'Immutable snapshot'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER valuation_snapshot BEFORE UPDATE ON "ReportJob" FOR EACH ROW EXECUTE FUNCTION protect_valuation_snapshot();
