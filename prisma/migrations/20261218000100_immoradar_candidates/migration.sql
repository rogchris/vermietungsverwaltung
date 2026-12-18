CREATE TABLE "AcquisitionCandidate" (
    "candidateId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "payload" JSONB NOT NULL,
    "projectId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AcquisitionCandidate_pkey" PRIMARY KEY ("candidateId"),
    CONSTRAINT "AcquisitionCandidate_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "AcquisitionProject"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AcquisitionCandidate_projectId_key" ON "AcquisitionCandidate"("projectId");
CREATE INDEX "AcquisitionCandidate_updatedAt_idx" ON "AcquisitionCandidate"("updatedAt");
