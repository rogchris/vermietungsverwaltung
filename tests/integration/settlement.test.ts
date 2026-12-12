import { afterAll, expect, it } from "vitest";
import { getDb } from "../../src/lib/db";
import { setAllocationKey, setOccupancy } from "../../src/modules/settlement/service";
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
