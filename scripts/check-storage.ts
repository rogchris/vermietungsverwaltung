import "dotenv/config";
import { getDb } from "../src/lib/db";
import { readPrivate } from "../src/lib/private-storage";
import { artifactName } from "../src/modules/reports/jobs";
import { isReadablePdf, matchesDocument } from "./storage-validation";

const db = getDb();
let documentErrors = 0;
let reportErrors = 0;
try {
  for (const doc of await db.document.findMany({ select: { id: true, size: true, sha256: true } })) {
    const bytes = await readPrivate("documents", doc.id).catch(() => null);
    if (!bytes || !matchesDocument(bytes, doc)) documentErrors++;
  }
  for (const job of await db.reportJob.findMany({ where: { status: "READY" }, select: { id: true, attempts: true } })) {
    const bytes = await readPrivate("reports", artifactName(job.id, job.attempts)).catch(() => null);
    if (!bytes || !await isReadablePdf(bytes)) reportErrors++;
  }
  console.log(`Fehlende oder beschädigte Dateien: ${documentErrors} Dokumente, ${reportErrors} PDF-Berichte.`);
  process.exitCode = documentErrors || reportErrors ? 1 : 0;
} finally { await db.$disconnect(); }
