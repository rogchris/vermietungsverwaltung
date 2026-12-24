import { expect, it } from "vitest";
import { Prisma } from "../../src/generated/prisma/client";
import { draftMonthlyRent } from "../../src/modules/leases/draft-rent";
import { provisionalRent } from "../../src/modules/valuation/finance";

const draft = { version: 1, party: "A", baseRent: 500, through: "2026-12-31", nextRent: { amount: 550, from: "2027-01-01" } };
const day = new Date("2026-12-15");
const unit = { id: "synthetic", status: "RENTED" as const, features: "", leaseDraft: draft, leases: [] };

it("verwendet die zum Stichtag bekannte Entwurfsmiete", () => {
  expect(draftMonthlyRent(draft, "2026-12-31")).toBe(500);
  expect(draftMonthlyRent(draft, "2027-01-01")).toBe(550);
  expect(draftMonthlyRent({ ...draft, startsOn: "2027-01-01" }, "2026-12-31")).toBeNull();
  expect(draftMonthlyRent({ ...draft, nextRent: undefined }, "2027-01-01")).toBeNull();
  expect(provisionalRent({ units: [unit] }, day)?.toFixed(2)).toBe("6000.00");
});

it("zählt Vertragsmieten vorrangig und lässt unvollständige Summen offen", () => {
  const lease = {
    id: "lease", startsOn: new Date("2026-01-01"), endsOn: null, dueDay: 3,
    terms: [{ id: "term", effectiveFrom: new Date("2026-01-01"), baseRent: new Prisma.Decimal(600),
      operatingCosts: new Prisma.Decimal(0), heatingCosts: new Prisma.Decimal(0) }],
  };
  expect(provisionalRent({ units: [{ ...unit, leases: [lease] }] }, day)).toBeNull();
  expect(provisionalRent({ units: [unit, { ...unit, leases: [lease] }] }, day)?.toFixed(2)).toBe("13200.00");
  expect(provisionalRent({ units: [unit, { ...unit, leaseDraft: null }] }, day)).toBeNull();
});
