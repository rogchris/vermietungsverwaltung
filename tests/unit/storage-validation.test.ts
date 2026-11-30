import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";
import { expect, it } from "vitest";
import { isReadablePdf, matchesDocument } from "../../scripts/storage-validation";

it("prüft Größe und SHA-256 eines Dokuments", () => {
  const bytes = Buffer.from("Synthetischer Beleg");
  const metadata = { size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  expect(matchesDocument(bytes, metadata)).toBe(true);
  expect(matchesDocument(bytes.subarray(1), metadata)).toBe(false);
  expect(matchesDocument(Buffer.from("synthetischer Beleg"), metadata)).toBe(false);
});

it("prüft PDF-Struktur und Seiten statt nur den Dateianfang", async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText("Synthetischer Bericht");
  const bytes = Buffer.from(await pdf.save());
  expect(await isReadablePdf(bytes)).toBe(true);
  expect(await isReadablePdf(bytes.subarray(0, -20))).toBe(false);
  expect(await isReadablePdf(Buffer.from("%PDF-1.7\nSynthetischer Fehler\n%%EOF\n"))).toBe(false);
  const empty = await PDFDocument.create();
  expect(await isReadablePdf(Buffer.from(await empty.save({ addDefaultPage: false })))).toBe(false);
});
