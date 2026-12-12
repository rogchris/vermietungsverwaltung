CREATE TABLE "Repair" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "completedOn" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "vendor" TEXT NOT NULL DEFAULT '',
    "expenseId" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "Repair_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Repair_unitId_fkey" FOREIGN KEY ("unitId") REFERENCES "RentalUnit"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Repair_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "Repair_expenseId_key" ON "Repair"("expenseId");
CREATE INDEX "Repair_unitId_completedOn_id_idx" ON "Repair"("unitId", "completedOn", "id");
