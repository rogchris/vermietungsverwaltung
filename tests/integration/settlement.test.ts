import { afterAll, expect, it } from "vitest";
import { getDb } from "../../src/lib/db";
import { setAllocationKey, setHeatingCharge, setOccupancy } from "../../src/modules/settlement/service";
import { loadDraftInput } from "../../src/modules/settlement/loader";
import { heatingInput } from "../../src/modules/settlement/validation";
import { generateReceivables, recordExpense, reverseEntry } from "../../src/modules/finance/service";
import { expenseInput } from "../../src/modules/finance/validation";
import { masterDataFixture } from "../support/master-data-fixture";
import { financeFixture } from "../support/finance-fixture";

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
