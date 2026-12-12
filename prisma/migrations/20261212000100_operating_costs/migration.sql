-- CreateEnum
CREATE TYPE "OperatingCostType" AS ENUM ('PROPERTY_TAX', 'WATER', 'SEWAGE', 'HEATING', 'ELEVATOR', 'STREET_CLEANING', 'WASTE', 'BUILDING_CLEANING', 'GARDEN', 'LIGHTING', 'CHIMNEY', 'INSURANCE', 'CARETAKER', 'ANTENNA_CABLE', 'LAUNDRY', 'OTHER');

-- CreateEnum
CREATE TYPE "AllocationKey" AS ENUM ('AREA', 'UNITS', 'PERSONS', 'DIRECT');

-- CreateEnum
CREATE TYPE "PaymentOrigin" AS ENUM ('BANK', 'SETTLEMENT_CREDIT');

-- AlterEnum
ALTER TYPE "ReceivableKind" ADD VALUE 'SETTLEMENT';

-- AlterEnum
ALTER TYPE "ReportType" ADD VALUE 'SETTLEMENT';

-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "operatingCostNote" TEXT,
ADD COLUMN     "operatingCostType" "OperatingCostType";

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "origin" "PaymentOrigin" NOT NULL DEFAULT 'BANK',
ADD COLUMN     "paidOutAmount" DECIMAL(16,2),
ADD COLUMN     "paidOutOn" DATE,
ADD COLUMN     "settlementStatementId" TEXT;

-- AlterTable
ALTER TABLE "RentReceivable" ADD COLUMN     "settlementAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
ADD COLUMN     "settlementStatementId" TEXT;

-- AlterTable
ALTER TABLE "ReportJob" ADD COLUMN     "settlementStatementId" TEXT;

-- CreateTable
CREATE TABLE "CostAllocationKey" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "costType" "OperatingCostType" NOT NULL,
    "key" "AllocationKey" NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CostAllocationKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LeaseOccupancy" (
    "id" TEXT NOT NULL,
    "leaseId" TEXT NOT NULL,
    "effectiveFrom" DATE NOT NULL,
    "persons" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeaseOccupancy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "HeatingCharge" (
    "id" TEXT NOT NULL,
    "leaseId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,
    "documentId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HeatingCharge_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Settlement" (
    "id" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "version" INTEGER NOT NULL,
    "settledOn" DATE NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedOn" DATE,
    "voidReason" TEXT,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementStatement" (
    "id" TEXT NOT NULL,
    "settlementId" TEXT NOT NULL,
    "leaseId" TEXT NOT NULL,
    "days" INTEGER NOT NULL,
    "totalCosts" DECIMAL(16,2) NOT NULL,
    "advances" DECIMAL(16,2) NOT NULL,
    "result" DECIMAL(16,2) NOT NULL,

    CONSTRAINT "SettlementStatement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementLine" (
    "id" TEXT NOT NULL,
    "statementId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "costType" "OperatingCostType" NOT NULL,
    "label" TEXT NOT NULL,
    "key" "AllocationKey",
    "totalAmount" DECIMAL(16,2) NOT NULL,
    "basis" TEXT NOT NULL,
    "share" TEXT NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL,

    CONSTRAINT "SettlementLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "CostAllocationKey_propertyId_costType_key" ON "CostAllocationKey"("propertyId", "costType");

-- CreateIndex
CREATE UNIQUE INDEX "LeaseOccupancy_leaseId_effectiveFrom_key" ON "LeaseOccupancy"("leaseId", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "HeatingCharge_leaseId_year_key" ON "HeatingCharge"("leaseId", "year");

-- CreateIndex
CREATE INDEX "Settlement_propertyId_year_idx" ON "Settlement"("propertyId", "year");

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_propertyId_year_version_key" ON "Settlement"("propertyId", "year", "version");

-- CreateIndex
CREATE INDEX "SettlementStatement_settlementId_idx" ON "SettlementStatement"("settlementId");

-- CreateIndex
CREATE INDEX "SettlementStatement_leaseId_idx" ON "SettlementStatement"("leaseId");

-- CreateIndex
CREATE UNIQUE INDEX "SettlementLine_statementId_position_key" ON "SettlementLine"("statementId", "position");

-- AddForeignKey
ALTER TABLE "RentReceivable" ADD CONSTRAINT "RentReceivable_settlementStatementId_fkey" FOREIGN KEY ("settlementStatementId") REFERENCES "SettlementStatement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_settlementStatementId_fkey" FOREIGN KEY ("settlementStatementId") REFERENCES "SettlementStatement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReportJob" ADD CONSTRAINT "ReportJob_settlementStatementId_fkey" FOREIGN KEY ("settlementStatementId") REFERENCES "SettlementStatement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CostAllocationKey" ADD CONSTRAINT "CostAllocationKey_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LeaseOccupancy" ADD CONSTRAINT "LeaseOccupancy_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "HeatingCharge" ADD CONSTRAINT "HeatingCharge_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementStatement" ADD CONSTRAINT "SettlementStatement_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementStatement" ADD CONSTRAINT "SettlementStatement_leaseId_fkey" FOREIGN KEY ("leaseId") REFERENCES "Lease"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementLine" ADD CONSTRAINT "SettlementLine_statementId_fkey" FOREIGN KEY ("statementId") REFERENCES "SettlementStatement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Höchstens eine aktive Abrechnung je Objekt und Jahr.
CREATE UNIQUE INDEX "Settlement_active_key" ON "Settlement"("propertyId", "year") WHERE "voidedOn" IS NULL;
