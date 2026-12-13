import { createHash } from "node:crypto";
import { z } from "zod";
import { MasterDataError } from "@/modules/stammdaten/mutations";
import { berlinToday } from "@/modules/stammdaten/calendar";
import { requiredText, optionalText } from "@/modules/stammdaten/validation";

export const bankCsvMaxBytes = 256 * 1024;
const maxRows = 250;

export const bankRowInput = z.object({
  reference: requiredText(200).regex(/^[^\p{Cc}]+$/u),
  receivedOn: z.iso.date().refine((value) => value <= berlinToday().toISOString().slice(0, 10)),
  amount: z.string().regex(/^(?!0+\.00$)\d{1,14}\.\d{2}$/),
  note: optionalText(500),
});

export function bankImportKey(reference: string) {
  return createHash("sha256").update(reference).digest("hex");
}

function readCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let state: "plain" | "quoted" | "closed" = "plain";
  const malformed = () => new MasterDataError(`CSV-Zeile ${rows.length + 1} enthält ungültige Anführungszeichen.`);
  const finishField = () => {
    row.push(field);
    field = "";
    state = "plain";
  };
  const finishRow = () => {
    finishField();
    if (row.length !== 1 || row[0].trim()) rows.push(row);
    row = [];
    if (rows.length > maxRows + 1) throw new MasterDataError(`Bitte höchstens ${maxRows} Umsätze auf einmal importieren.`);
  };

  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (state === "quoted") {
      if (char !== '"') field += char;
      else if (text[index + 1] === '"') {
        field += '"';
        index++;
      } else state = "closed";
    } else if (char === ";") {
      finishField();
    } else if (char === "\r" || char === "\n") {
      if (char === "\r" && text[index + 1] === "\n") index++;
      finishRow();
    } else if (state === "closed") {
      throw malformed();
    } else if (char === '"') {
      if (field) throw malformed();
      state = "quoted";
    } else {
      field += char;
    }
  }

  if (state === "quoted") throw malformed();
  if (row.length || field || state === "closed") finishRow();
  return rows;
}

export function parseBankCsv(text: string) {
  const [header, ...rows] = readCsv(text.replace(/^\uFEFF/, ""));
  if (header?.map((cell) => cell.trim()).join(";") !== "Umsatz-ID;Buchungsdatum;Betrag;Währung;Verwendungszweck" || !rows.length) {
    throw new MasterDataError("Bitte eine CSV-Datei mit der angegebenen Kopfzeile und mindestens einem Umsatz auswählen.");
  }
  const references = new Set<string>();
  let debits = 0;
  const credits = rows.flatMap((cells, index) => {
    const [reference, bookingDate, value, currency, note] = cells.map((cell) => cell.trim());
    const invalid = () => new MasterDataError(`CSV-Datensatz ${index + 2} enthält ungültige Angaben. Prüfe Datum, EUR-Betrag, Umsatz-ID und Verwendungszweck.`);
    if (cells.length !== 5 || currency !== "EUR") throw invalid();
    const [amount, cents = ""] = value.replace(",", ".").split(".");
    if (!/^-?\d{1,14}(?:[.,]\d{1,2})?$/.test(value)) throw invalid();
    const canonical = `${amount.replace(/^-/, "").replace(/^0+(?=\d)/, "")}.${cents.padEnd(2, "0")}`;
    const receivedOn = bookingDate.replace(/^(\d{2})\.(\d{2})\.(\d{4})$/, "$3-$2-$1");
    const result = bankRowInput.safeParse({ reference, receivedOn, amount: canonical, note });
    if (!result.success) throw invalid();
    if (value.startsWith("-")) {
      debits++;
      return [];
    }
    if (references.has(reference)) throw new MasterDataError(`CSV-Datensatz ${index + 2} verwendet eine doppelte Umsatz-ID. Bitte prüfe die Datei.`);
    references.add(reference);
    return [result.data];
  });
  return { credits, debits };
}
