import { expect, it } from "vitest";
import { rentalContext } from "../../src/modules/valuation/analysis";

const day = new Date("2026-12-15");
const owner = { status: "UNRENTABLE" as const, features: "Selbst genutzt. Balkon", leases: [] };
const rented = { status: "RENTED" as const, features: "Synthetische Notiz", leases: [] };

it("trennt dokumentierte Eigennutzung von fehlendem Mietvertrag", () => {
  expect(rentalContext([owner, rented], day)).toEqual({
    units: 2, selfUsed: 1, missingContract: 1, missingRent: 0, unknownUse: 0,
  });
});

it("unterstellt bei nicht vermietbaren Einheiten keine Eigennutzung", () => {
  expect(rentalContext([{ ...owner, features: "Renovierung" }], day)).toMatchObject({
    selfUsed: 0, unknownUse: 1, missingContract: 0,
  });
});
