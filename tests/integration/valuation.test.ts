import { afterAll, it, expect } from "vitest";
import { masterDataFixture } from "../support/master-data-fixture";
import { financeFixture } from "../support/finance-fixture";
import { getDb } from "../../src/lib/db";
import { writeMasterData } from "../../src/modules/stammdaten/mutations";
import { applyRevision, type Change } from "../../src/modules/valuation/write";
import { series, market } from "../../src/modules/valuation/market";
import { collect } from "../../src/modules/valuation/finance";
import { approved, sanitized, sign } from "../../src/modules/valuation/analysis";
import { renderValuation } from "../../src/modules/valuation/report";
import { enqueueReport } from "../../src/modules/reports/jobs";
const db = getDb();
afterAll(() => db.$disconnect());
const index = series.parse({
  source: "Synthetische Testreihe",
  url: "https://example.org",
  updated: "2025-01-03",
  type: "OTHER",
  state: "HE",
  points: [
    { period: "2024-Q1", value: 100 },
    { period: "2024-Q2", value: 105 },
    { period: "2024-Q4", value: 110 },
  ],
});
it("prüft Cachefrist, manuellen Abruf und Offline-Fallback", async () => {
  let calls = 0;
  const key = crypto.randomUUID();
  const provider = {
    key,
    load: async () => {
      if (++calls > 1) throw Error();
      return [index];
    },
  };
  try {
    await market(false, provider);
    await market(false, provider);
    expect(calls).toBe(1);
    const fallback = await market(true, provider);
    expect(calls).toBe(2);
    expect(fallback.warning).toContain("fehlgeschlagen");
    expect(fallback.all).toContainEqual(index);
  } finally {
    await db.priceCache.deleteMany({ where: { key } });
  }
});
it("versioniert Korrekturen, aktualisiert abhängige Werte und bewahrt das eingefrorene PDF", async () => {
  const user = await masterDataFixture();
  try {
    const { propertyId, leaseId } = await financeFixture(user.id, user.prefix, "2024-01-01");
    const run = (input: Change, all = [index]) =>
      writeMasterData((tx) => applyRevision(tx, user.id, propertyId, input, all));
    const manual = { kind: "manual" as const, amount: "100000", source: "Gutachten", on: new Date("2024-01-05") };
    await run(manual);
    await run({ kind: "refresh" });
    await run({ kind: "refresh" });
    const active = () => db.valuation.findMany({ where: { propertyId, retired: null }, orderBy: { on: "asc" } });
    const [original, auto] = await active();
    expect(auto.amount.toNumber()).toBe(110000);
    expect(await db.valuation.count({ where: { propertyId } })).toBe(2);
    const later = await run({ ...manual, on: new Date("2025-01-15"), amount: "120000" });
    expect(later).toBe("");
    const last = (await active()).at(-1)!;
    const expense = await db.expense.create({
      data: {
        id: crypto.randomUUID(),
        propertyId,
        category: "OTHER",
        paidOn: new Date("2024-02-01"),
        amount: 500,
        description: "Test",
      },
    });
    const decision = {
      kind: "expense" as const,
      id: expense.id,
      previous: "",
      rule: "Gemischte Rechnung",
      amount: "250",
    };
    await expect(run({ ...decision, amount: "501" })).rejects.toThrow();
    await run({ ...decision, review: "on" });
    const proposal = await collect(db, propertyId, []);
    expect(proposal.items[0].rows["Unbestätigte Anteile"]).toContain("250,00");
    expect(proposal.items[0].rows.Investitionen).toContain("vorläufig");
    await run({ ...decision, previous: proposal.properties[0].expenses[0].decisions[0].id });
    const data = await collect(db, propertyId, []);
    expect(data.items[0].rows.Investitionen).toBe("250,00 €");
    expect(JSON.stringify(sanitized(data))).not.toContain(user.prefix);
    const text = "Analyse <script>";
    const token = sign(text, user.id, propertyId, data) + text;
    expect(() => approved(token, "fremd", propertyId, data)).toThrow();
    const id = crypto.randomUUID();
    await enqueueReport(user.id, id, propertyId, "VALUATION", new Date(), 1, undefined, token);
    const html = async () =>
      renderValuation((await db.reportJob.findUniqueOrThrow({ where: { id } })).valuationSnapshot);
    const before = await html();
    expect(before).toContain("Analyse &lt;script&gt;");
    await expect(db.reportJob.update({ where: { id }, data: { valuationSnapshot: {} } })).rejects.toThrow();
    await run({ ...manual, id: original.id, amount: "90000" }, []);
    const corrected = await active();
    expect(corrected[1].amount.toNumber()).toBe(99000);
    expect(corrected[2].id).toBe(last.id);
    await db.rentCondition.updateMany({ where: { leaseId }, data: { baseRent: 900 } });
    await db.expense.update({ where: { id: expense.id }, data: { voidedOn: new Date() } });
    await run({ kind: "withdraw", id: corrected[0].id, confirm: "on" }, []);
    expect(await active()).toHaveLength(1);
    expect(await db.valuation.count({ where: { propertyId, retired: "INVALID" } })).toBe(1);
    expect(await html()).toBe(before);
    await run(manual);
    expect((await active())[1].amount.toNumber()).toBe(110000);
  } finally {
    await user.dispose();
  }
});
