ALTER TABLE "Lease" ADD COLUMN "receivablesFrom" DATE;

CREATE TABLE "PortfolioImport" (
    "importId" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "propertyCount" INTEGER NOT NULL,
    "leaseCount" INTEGER NOT NULL,
    "valuationCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PortfolioImport_pkey" PRIMARY KEY ("importId"),
    CONSTRAINT "PortfolioImport_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "PortfolioImport_actorId_createdAt_idx" ON "PortfolioImport"("actorId", "createdAt");
