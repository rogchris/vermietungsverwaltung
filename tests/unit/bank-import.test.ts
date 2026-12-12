import { expect, it } from "vitest";
import { bankImportKey, parseBankCsv } from "../../src/modules/finance/bank-import";

const header = "Umsatz-ID;Buchungsdatum;Betrag;Währung;Verwendungszweck";

it("liest UTF-8-CSV mit deutschen Datums- und Geldformaten sowie maskierten Feldern", () => {
  const csv = '\uFEFF' + header + '\r\nA-001;01.12.2025;600,00;EUR;"Miete; ""Dezember"""\r\nA-002;2025-12-01;-20,50;EUR;Ausgang';
  expect(parseBankCsv(csv)).toEqual({
    credits: [{ reference: "A-001", receivedOn: "2025-12-01", amount: "600.00", note: 'Miete; "Dezember"' }],
    debits: 1,
  });
  expect(bankImportKey("A-001")).toHaveLength(64);
});

it.each([
  ["A;2025-02-29;600,00;EUR;Miete", "ungültige Angaben"],
  ["A;2025-12-01;600,001;EUR;Miete", "ungültige Angaben"],
  ["A;2025-12-01;0,00;EUR;Miete", "ungültige Angaben"],
  ["A;2025-12-01;600;USD;Miete", "ungültige Angaben"],
  ['A;2025-12-01;600;EUR;"Miete', "Anführungszeichen"],
  ["A;2025-12-01;600;EUR;Miete\nA;2025-12-01;600;EUR;Miete", "doppelte Umsatz-ID"],
])("weist einen ungültigen Import mit Zeilenhinweis ab (%s)", (csv, message) => {
  expect(() => parseBankCsv(header + "\n" + csv)).toThrow(message);
});
