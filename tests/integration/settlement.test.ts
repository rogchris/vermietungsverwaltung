import { afterAll, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { storeDocument } from "../../src/modules/documents/service";
import { getDb } from "../../src/lib/db";
import { Prisma } from "../../src/generated/prisma/client";
import { finalizeSettlement, setAllocationKey, setHeatingCharge, setOccupancy, voidSettlement } from "../../src/modules/settlement/service";
import { financeReport } from "../../src/modules/finance/report";
import { enqueueReport } from "../../src/modules/reports/jobs";
import { reportHtml } from "../../src/modules/reports/content";
import { berlinToday } from "../../src/modules/stammdaten/calendar";
import { loadDraftInput, loadSettlementReview, settlementProperties } from "../../src/modules/settlement/loader";
import { heatingInput } from "../../src/modules/settlement/validation";
import { assignPayment, correctReceivable, generateReceivables, payOutCredit, recordExpense, recordPayment, reverseEntry, runFinanceWrite } from "../../src/modules/finance/service";
import { correctionInput, expenseInput, paymentInput } from "../../src/modules/finance/validation";
import { masterDataFixture } from "../support/master-data-fixture";
import { financeFixture } from "../support/finance-fixture";
import { exportSnapshot } from "../../src/modules/administration/export";

const db = getDb();
afterAll(() => db.$disconnect());

it("speichert Verteilerschlüssel und lehnt Heizkosten ab", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId } = await financeFixture(user.id, user.prefix);
    await setAllocationKey(user.id, { propertyId, costType: "WASTE", key: "PERSONS" });
    await setAllocationKey(user.id, { propertyId, costType: "WASTE", key: "UNITS" });
    expect((await db.costAllocationKey.findUnique({ where: { propertyId_costType: { propertyId, costType: "WASTE" } } }))?.key).toBe("UNITS");
    await expect(setAllocationKey(user.id, { propertyId, costType: "HEATING", key: "AREA" })).rejects.toThrow("Heizkosten werden aus der Messdienst-Abrechnung übernommen.");
  } finally { await user.dispose(); }
});

it("speichert Personenzahlen und lehnt Werte vor Vertragsbeginn ab", async () => {
  const user = await masterDataFixture();
  try {
    const { leaseId } = await financeFixture(user.id, user.prefix, "2000-01-01");
    await setOccupancy(user.id, { leaseId, effectiveFrom: new Date("2000-01-01"), persons: 2 });
    await setOccupancy(user.id, { leaseId, effectiveFrom: new Date("2000-01-01"), persons: 3 });
    expect((await db.leaseOccupancy.findMany({ where: { leaseId } })).map((row) => row.persons)).toEqual([3]);
    await expect(setOccupancy(user.id, { leaseId, effectiveFrom: new Date("1999-12-31"), persons: 2 })).rejects.toThrow("Die Personenzahl kann nicht vor Vertragsbeginn gelten.");
  } finally { await user.dispose(); }
});

const water = (propertyId: string, paidOn: string, amount = "120") => expenseInput.parse({ id: crypto.randomUUID(), propertyId, unitId: "", paidOn, amount,
  category: "OPERATING", operatingCostType: "WATER", description: "Synthetisches Wasser", vendor: "" });

it("lädt Vorauszahlungen, Ausgaben und Heizkosten eines Jahres", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId, leaseId } = await financeFixture(user.id, user.prefix, "2000-01-01");
    await generateReceivables(user.id, new Date("2000-01-01"), propertyId);
    await generateReceivables(user.id, new Date("2000-02-01"), propertyId);
    const february = await db.rentReceivable.findFirstOrThrow({ where: { leaseId, period: new Date("2000-02-01") } });
    await reverseEntry(user.id, "receivable", february.id, "Synthetischer Storno");
    await recordExpense(user.id, water(propertyId, "2000-06-01"));
    await recordExpense(user.id, water(propertyId, "2001-01-15"));
    await setHeatingCharge(user.id, heatingInput.parse({ leaseId, year: "2000", amount: "410.00" }));
    const input = await loadDraftInput(propertyId, 2000);
    expect(input.expenses.map((row) => row.amount.toFixed(2))).toEqual(["120.00"]);
    expect(input.advances[leaseId].operating.toFixed(2)).toBe("100.00");
    expect(input.heating[leaseId].toFixed(2)).toBe("410.00");
    expect(input.leases[0].parties).toEqual(["Test Person"]);
    expect(input.units.map((unit) => unit.livingArea.toFixed(2))).toEqual(["85.00"]);
  } finally { await user.dispose(); }
});

it("vergleicht Kostenarten mit dem Vorjahr und meldet nur fehlende direkt verknüpfte Belege", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId } = await financeFixture(user.id, user.prefix, "2000-01-01");
    const documented = water(propertyId, "2000-02-01", "30");
    const missing = water(propertyId, "2000-06-01", "120");
    const voided = water(propertyId, "2000-06-02", "900");
    await recordExpense(user.id, water(propertyId, "1999-12-31", "100"));
    await recordExpense(user.id, { ...water(propertyId, "1999-06-01", "70"), operatingCostType: "WASTE" });
    await recordExpense(user.id, documented);
    await recordExpense(user.id, missing);
    await recordExpense(user.id, voided);
    await reverseEntry(user.id, "expense", voided.id, "Synthetischer Storno");
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const form = new FormData();
    form.set("propertyId", propertyId);
    form.set("expenseId", documented.id);
    form.set("type", "INVOICE");
    form.set("description", "");
    form.set("file", new File([Buffer.from(await pdf.save())], "synthetisch.pdf", { type: "application/pdf" }));
    await storeDocument(user.id, form);

    const review = await loadSettlementReview(propertyId, 2000);
    expect(review.hasPrior).toBe(true);
    expect(review.costs.map(({ current, previous, difference }) => [current?.toFixed(2), previous?.toFixed(2), difference?.toFixed(2)])).toEqual([
      ["150.00", "100.00", "50.00"], [undefined, "70.00", "-70.00"],
    ]);
    expect(review.missingDocuments.map(({ id }) => id)).toEqual([missing.id]);
    const noBaseline = await loadSettlementReview(propertyId, 1999);
    expect(noBaseline.hasPrior).toBe(false);
    expect(noBaseline.costs.every(({ difference }) => difference === null)).toBe(true);
  } finally { await user.dispose(); }
});

// Ein Objekt mit einer Einheit, ganzjährig 2000 vermietet, 100,00 € Betriebskostenvorauszahlung je Monat.
async function settledYear(actor: string, label: string, waterCost: string) {
  const fixture = await financeFixture(actor, label, "2000-01-01");
  for (let month = 1; month <= 12; month++) await generateReceivables(actor, new Date(Date.UTC(2000, month - 1, 1)), fixture.propertyId);
  await recordExpense(actor, water(fixture.propertyId, "2000-06-01", waterCost));
  return fixture;
}
const thisYear = () => financeReport(new Date(Date.UTC(berlinToday().getUTCFullYear(), 0, 1)), 12, null);

it("schreibt fest und bucht eine Nachzahlung mit Snapshot und Audit", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId, leaseId } = await settledYear(user.id, user.prefix, "1500");
    const before = await thisYear();
    const id = await finalizeSettlement(user.id, propertyId, 2000);
    const statement = await db.settlementStatement.findFirstOrThrow({ where: { settlementId: id }, include: { lines: true } });
    expect([statement.totalCosts.toFixed(2), statement.advances.toFixed(2), statement.result.toFixed(2)]).toEqual(["1500.00", "1200.00", "300.00"]);
    expect(statement.lines.map((line) => [line.costType, line.amount.toFixed(2)])).toEqual([["WATER", "1500.00"]]);
    const receivable = await db.rentReceivable.findFirstOrThrow({ where: { leaseId, kind: "SETTLEMENT" } });
    expect(receivable.settlementAmount.toFixed(2)).toBe("300.00");
    expect(receivable.settlementStatementId).toBe(statement.id);
    expect((+receivable.dueOn - +receivable.bookedOn) / 86_400_000).toBe(30);
    expect(await db.auditEvent.count({ where: { actorId: user.id, action: { in: ["settlement.finalized", "receivable.settlement_created"] } } })).toBe(2);
    const after = await thisYear();
    expect(after.scheduled.toFixed(2)).toBe(before.scheduled.toFixed(2));
  } finally { await user.dispose(); }
});

it("bucht ein Guthaben als Gutschrift, die keine Einnahme ist", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId } = await settledYear(user.id, user.prefix, "1000");
    const before = await thisYear();
    const id = await finalizeSettlement(user.id, propertyId, 2000);
    const credit = await db.payment.findFirstOrThrow({ where: { settlementStatement: { settlementId: id } } });
    expect([credit.origin, credit.amount.toFixed(2), credit.note]).toEqual(["SETTLEMENT_CREDIT", "200.00", "Guthaben Nebenkostenabrechnung 2000"]);
    expect((await thisYear()).received.toFixed(2)).toBe(before.received.toFixed(2));
  } finally { await user.dispose(); }
});

it("verweigert zweites gleichzeitiges Festschreiben", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId } = await settledYear(user.id, user.prefix, "1500");
    const results = await Promise.allSettled([1, 2].map(() => runFinanceWrite(() => finalizeSettlement(user.id, propertyId, 2000))));
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")?.reason.message).toBe("Für dieses Jahr wurde bereits eine Abrechnung festgeschrieben.");
    expect(await db.settlement.count({ where: { propertyId, year: 2000, voidedOn: null } })).toBe(1);
  } finally { await user.dispose(); }
});

it("verweigert Festschreiben mit offenen Punkten oder im laufenden Jahr", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId, leaseId } = await settledYear(user.id, user.prefix, "1500");
    await db.expense.create({ data: { id: crypto.randomUUID(), propertyId, paidOn: new Date("2000-03-01"), amount: "10", category: "OPERATING", description: "Ohne Kostenart" } });
    await expect(finalizeSettlement(user.id, propertyId, 2000)).rejects.toThrow("Die Abrechnung hat noch offene Punkte.");
    await expect(finalizeSettlement(user.id, propertyId, berlinToday().getUTCFullYear())).rejects.toThrow("Das Abrechnungsjahr ist noch nicht abgeschlossen.");
    expect(await db.settlement.count({ where: { propertyId } })).toBe(0);
    expect(leaseId).toBeTruthy();
  } finally { await user.dispose(); }
});

it("sperrt Heizkosten nach dem Festschreiben und Guthaben für fremde Forderungen", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId, leaseId } = await settledYear(user.id, user.prefix, "1000");
    const id = await finalizeSettlement(user.id, propertyId, 2000);
    await expect(setHeatingCharge(user.id, heatingInput.parse({ leaseId, year: "2000", amount: "1" }))).rejects.toThrow("Für dieses Jahr ist bereits eine Abrechnung festgeschrieben.");
    const credit = await db.payment.findFirstOrThrow({ where: { settlementStatement: { settlementId: id } } });
    const other = await settledYear(user.id, user.prefix + "-2", "10");
    const foreign = await db.rentReceivable.findFirstOrThrow({ where: { leaseId: other.leaseId } });
    await db.payment.update({ where: { id: credit.id }, data: { propertyId: other.propertyId } });
    await expect(assignPayment(user.id, credit.id, crypto.randomUUID(), { receivableId: foreign.id, amount: new Prisma.Decimal("10") }))
      .rejects.toThrow("Ein Guthaben kann nur mit Forderungen desselben Mietverhältnisses verrechnet werden.");
    await db.payment.update({ where: { id: credit.id }, data: { propertyId } });
  } finally { await user.dispose(); }
});

it("rendert die Abrechnung aus dem Snapshot", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId } = await settledYear(user.id, user.prefix, "1500");
    const id = await finalizeSettlement(user.id, propertyId, 2000);
    const statement = await db.settlementStatement.findFirstOrThrow({ where: { settlementId: id } });
    const expense = await db.expense.findFirstOrThrow({ where: { propertyId } });
    await reverseEntry(user.id, "expense", expense.id, "Synthetischer Storno nach dem Festschreiben");
    const jobId = crypto.randomUUID();
    await enqueueReport(user.id, jobId, propertyId, "SETTLEMENT", new Date("2000-01-01"), 12, statement.id);
    const html = await reportHtml(await db.reportJob.findUniqueOrThrow({ where: { id: jobId } }));
    expect(html).toContain("Nebenkostenabrechnung");
    expect(html).toContain("Berichtszeitraum 01.01.2000 – 31.12.2000");
    expect(html).toContain("Test Person");
    expect(html).toContain("1.500,00 €");
    expect(html).toContain("Nachzahlung");
    expect(html).toContain("Berechnungshilfe – bitte vor Versand prüfen.");
    expect(html).toContain("Davon noch offene Vorauszahlungen");
    expect(html).toContain("1.200,00 €");
    expect(() => enqueueReport(user.id, crypto.randomUUID(), propertyId, "SETTLEMENT", new Date("2000-01-01"), 12)).toThrow("Bitte die Nebenkostenabrechnung aus der Abrechnung erstellen.");
  } finally { await user.dispose(); }
});

it("storniert eine Abrechnung und erlaubt eine neue Fassung", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId, leaseId } = await settledYear(user.id, user.prefix, "1500");
    const first = await finalizeSettlement(user.id, propertyId, 2000);
    await voidSettlement(user.id, { id: first, reason: "Synthetische Korrektur" });
    expect((await db.settlement.findUniqueOrThrow({ where: { id: first } })).voidReason).toBe("Synthetische Korrektur");
    expect((await db.rentReceivable.findFirstOrThrow({ where: { leaseId, kind: "SETTLEMENT" } })).voidedOn).not.toBeNull();
    const second = await finalizeSettlement(user.id, propertyId, 2000);
    expect((await db.settlement.findUniqueOrThrow({ where: { id: second } })).version).toBe(2);
    expect(await db.rentReceivable.count({ where: { leaseId, kind: "SETTLEMENT", voidedOn: null } })).toBe(1);
    expect(await db.auditEvent.count({ where: { actorId: user.id, action: "settlement.voided", targetId: first } })).toBe(1);
    await expect(voidSettlement(user.id, { id: first, reason: "Erneut" })).rejects.toThrow("Die Abrechnung wurde bereits storniert.");
  } finally { await user.dispose(); }
});

it("verweigert Storno bei verrechneter Nachzahlung", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId, leaseId } = await settledYear(user.id, user.prefix, "1500");
    const id = await finalizeSettlement(user.id, propertyId, 2000);
    const receivable = await db.rentReceivable.findFirstOrThrow({ where: { leaseId, kind: "SETTLEMENT" } });
    await recordPayment(user.id, paymentInput.parse({ id: crypto.randomUUID(), propertyId, receivedOn: "2000-12-31", amount: "300", note: "",
      allocations: [{ receivableId: receivable.id, amount: "300" }] }));
    await expect(voidSettlement(user.id, { id, reason: "Synthetisch" })).rejects.toThrow("Löse zuerst die Zuordnungen der Nachzahlung oder des Guthabens.");
    expect((await db.settlement.findUniqueOrThrow({ where: { id } })).voidedOn).toBeNull();
  } finally { await user.dispose(); }
});

it("zahlt Restguthaben aus und weist es als Abfluss aus", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId } = await settledYear(user.id, user.prefix, "1000");
    const id = await finalizeSettlement(user.id, propertyId, 2000);
    const credit = await db.payment.findFirstOrThrow({ where: { settlementStatement: { settlementId: id } } });
    await db.rentReceivable.create({ data: { leaseId: (await db.settlementStatement.findFirstOrThrow({ where: { settlementId: id } })).leaseId,
      period: new Date("2001-01-01"), dueOn: new Date("2001-01-03"), bookedOn: new Date("2001-01-01"), baseRent: 0, operating: 20, heating: 0 } });
    const due = await db.rentReceivable.findFirstOrThrow({ where: { period: new Date("2001-01-01"), lease: { unit: { propertyId } } } });
    await assignPayment(user.id, credit.id, crypto.randomUUID(), { receivableId: due.id, amount: new Prisma.Decimal("20") });
    const today = berlinToday();
    await payOutCredit(user.id, { paymentId: credit.id, paidOutOn: today });
    expect((await db.payment.findUniqueOrThrow({ where: { id: credit.id } })).paidOutAmount?.toFixed(2)).toBe("180.00");
    const report = await financeReport(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1)), 1, propertyId);
    expect(report.received.toFixed(2)).toBe("-180.00");
    await expect(payOutCredit(user.id, { paymentId: credit.id, paidOutOn: today })).rejects.toThrow("Das Guthaben wurde bereits ausgezahlt.");
    const later = await db.rentReceivable.create({ data: { leaseId: due.leaseId, period: new Date("2001-02-01"), dueOn: new Date("2001-02-03"), bookedOn: new Date("2001-02-01"), baseRent: 0, operating: 20, heating: 0 } });
    await expect(assignPayment(user.id, credit.id, crypto.randomUUID(), { receivableId: later.id, amount: new Prisma.Decimal("10") })).rejects.toThrow("Der verfügbare Zahlungsbetrag reicht nicht aus.");
    await expect(voidSettlement(user.id, { id, reason: "Synthetisch" })).rejects.toThrow("Löse zuerst die Zuordnungen der Nachzahlung oder des Guthabens.");
  } finally { await user.dispose(); }
});

it("storniert Nachzahlungen und Guthaben nur über die Abrechnung", async () => {
  const user = await masterDataFixture();
  try {
    const debit = await settledYear(user.id, user.prefix, "1500");
    await finalizeSettlement(user.id, debit.propertyId, 2000);
    const receivable = await db.rentReceivable.findFirstOrThrow({ where: { leaseId: debit.leaseId, kind: "SETTLEMENT" } });
    const message = "Nachzahlungen und Guthaben werden über die Nebenkostenabrechnung storniert.";
    await expect(reverseEntry(user.id, "receivable", receivable.id, "Synthetisch")).rejects.toThrow(message);
    await expect(correctReceivable(user.id, correctionInput.parse({ id: receivable.id, reason: "Synthetisch", baseRent: "0", operating: "1", heating: "0" }))).rejects.toThrow(message);
    const credit = await settledYear(user.id, user.prefix + "-2", "1000");
    const id = await finalizeSettlement(user.id, credit.propertyId, 2000);
    const payment = await db.payment.findFirstOrThrow({ where: { settlementStatement: { settlementId: id } } });
    await expect(reverseEntry(user.id, "payment", payment.id, "Synthetisch")).rejects.toThrow(message);
  } finally { await user.dispose(); }
});

it("schreibt zwei Abrechnungsjahre im selben Monat mit je einer Nachzahlung fest", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId, leaseId } = await financeFixture(user.id, user.prefix, "1999-01-01");
    for (let month = 0; month < 24; month++) await generateReceivables(user.id, new Date(Date.UTC(1999, month, 1)), propertyId);
    await recordExpense(user.id, water(propertyId, "1999-06-01", "1500"));
    await recordExpense(user.id, water(propertyId, "2000-06-01", "1500"));
    await finalizeSettlement(user.id, propertyId, 1999);
    await finalizeSettlement(user.id, propertyId, 2000);
    const rows = await db.rentReceivable.findMany({ where: { leaseId, kind: "SETTLEMENT", voidedOn: null }, orderBy: { period: "asc" } });
    expect(rows.map((row) => row.period.toISOString().slice(0, 7))).toEqual(["1999-12", "2000-12"]);
  } finally { await user.dispose(); }
});

it("bietet archivierte Immobilien für die Schlussabrechnung an", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId } = await financeFixture(user.id, user.prefix, "2000-01-01");
    await db.property.update({ where: { id: propertyId }, data: { archivedAt: new Date() } });
    expect((await settlementProperties()).find((row) => row.id === propertyId)?.archived).toBe(true);
  } finally { await user.dispose(); }
});

const htmlOf = async (userId: string, propertyId: string, type: "PAYMENTS" | "RENT", period: Date) => {
  const jobId = crypto.randomUUID();
  await enqueueReport(userId, jobId, propertyId, type, period, 1);
  return reportHtml(await db.reportJob.findUniqueOrThrow({ where: { id: jobId } }));
};

it("führt Guthaben und Auszahlung im Zahlungsbericht nicht als Zahlungseingang", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId } = await settledYear(user.id, user.prefix, "1000");
    const id = await finalizeSettlement(user.id, propertyId, 2000);
    const credit = await db.payment.findFirstOrThrow({ where: { settlementStatement: { settlementId: id } } });
    const today = berlinToday();
    const month = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 1));
    const before = await htmlOf(user.id, propertyId, "PAYMENTS", month);
    expect(before).not.toContain("<td>Guthaben Nebenkostenabrechnung 2000</td>");
    await payOutCredit(user.id, { paymentId: credit.id, paidOutOn: today });
    const after = await htmlOf(user.id, propertyId, "PAYMENTS", month);
    expect(after).not.toContain("<td>Guthaben Nebenkostenabrechnung 2000</td>");
    expect(after).toContain("<td>Auszahlung Guthaben Nebenkostenabrechnung 2000</td>");
    expect(after).toContain("<td>-200,00 €</td>");
  } finally { await user.dispose(); }
});

it("kennzeichnet Nachzahlungen im Mietbericht statt sie mit 0 € Miete zu zeigen", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId } = await settledYear(user.id, user.prefix, "1500");
    await finalizeSettlement(user.id, propertyId, 2000);
    const html = await htmlOf(user.id, propertyId, "RENT", new Date(Date.UTC(2000, 11, 1)));
    expect(html).toContain("<td>2000-12</td>");
    expect(html).toContain("<td>2000-12 · Nachzahlung Nebenkostenabrechnung</td>");
  } finally { await user.dispose(); }
});

it("nimmt alle Daten der Nebenkostenabrechnung in den fachlichen Export auf", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId, leaseId } = await financeFixture(user.id, user.prefix, "2000-01-01");
    await generateReceivables(user.id, new Date("2000-01-01"), propertyId);
    await recordExpense(user.id, water(propertyId, "2000-06-01"));
    await setAllocationKey(user.id, { propertyId, costType: "WATER", key: "UNITS" });
    await setOccupancy(user.id, { leaseId, effectiveFrom: new Date("2000-01-01"), persons: 2 });
    await setHeatingCharge(user.id, heatingInput.parse({ leaseId, year: "2000", amount: "410.00" }));
    const settlementId = await finalizeSettlement(user.id, propertyId, 2000);
    const data = await exportSnapshot();
    expect(data.costAllocationKeys).toContainEqual(expect.objectContaining({ propertyId, costType: "WATER", key: "UNITS" }));
    expect(data.leaseOccupancies).toContainEqual(expect.objectContaining({ leaseId, persons: 2 }));
    expect(data.heatingCharges).toContainEqual(expect.objectContaining({ leaseId, year: 2000 }));
    expect(data.settlements).toContainEqual(expect.objectContaining({ id: settlementId, propertyId, year: 2000 }));
    const statement = data.settlementStatements.find((row) => row.settlementId === settlementId)!;
    expect(statement.leaseId).toBe(leaseId);
    expect(data.settlementLines.some((row) => row.statementId === statement.id && row.costType === "WATER")).toBe(true);
  } finally { await user.dispose(); }
});
