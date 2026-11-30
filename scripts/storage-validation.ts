import { createHash } from "node:crypto";
import { PDFDocument } from "pdf-lib";

export function matchesDocument(bytes: Buffer, metadata: { size: number; sha256: string }) {
  return bytes.length === metadata.size && createHash("sha256").update(bytes).digest("hex") === metadata.sha256;
}

export async function isReadablePdf(bytes: Buffer) {
  if (bytes.subarray(0, 5).toString("ascii") !== "%PDF-" ||
      !/%%EOF[\x00\t\n\f\r ]*$/.test(bytes.subarray(-1024).toString("latin1"))) return false;
  try {
    const pdf = await PDFDocument.load(bytes, { throwOnInvalidObject: true });
    return pdf.getPageCount() > 0;
  } catch {
    return false;
  }
}
