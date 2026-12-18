import { expect, it } from "vitest";
import { readFile } from "node:fs/promises";
import { Prisma } from "../../src/generated/prisma/client";
import { buildPortfolioSummary, type PortfolioProperty } from "../../src/modules/portfolio-transfer/portfolio-summary";
import { candidateSchema } from "../../src/modules/portfolio-transfer/candidate-schema";
import { compareCandidate } from "../../src/modules/portfolio-transfer/candidate-service";

const d = (value: string) => new Prisma.Decimal(value);
const today = new Date("2026-12-18T12:00:00.000Z");
const property = (bankFinancing: unknown, selfUsed = false, monthlyRent = "1000.00"): PortfolioProperty => ({
  bankFinancing, purchaseDate: null,
  units: [{ status: selfUsed ? "UNRENTABLE" : "RENTED", features: selfUsed ? "selbst genutzt" : "", leases: selfUsed ? [] : [{
    startsOn: new Date("2020-01-01T00:00:00.000Z"), endsOn: null,
    terms: [{ effectiveFrom: new Date("2026-01-01T00:00:00.000Z"), baseRent: d(monthlyRent) }],
  }] }],
  valuations: [{ amount: d("200000.00") }],
});

it("exports complete v2 totals without exposing object-level data", () => {
  const result = buildPortfolioSummary([property({ version: 2, balance: "100000.00", monthlyPayment: "600.00", monthlyOwnerCosts: "100.00", rentIsNet: false })], today);
  expect(result).toEqual({ format: "portfolio-summary", version: 1, as_of: "2026-12-18", complete: true, missing: [],
    monthly_surplus: "260.00", total_debt: "100000.00", total_value: "200000.00" });
});

it("applies the configurable rent loss rate only to gross rent pools", () => {
  const grossRent = property({ version: 2, balance: "100000.00", monthlyPayment: "600.00", monthlyOwnerCosts: "100.00", rentIsNet: false });
  const netRent = property({ version: 2, balance: "100000.00", monthlyPayment: "600.00", monthlyOwnerCosts: "100.00", rentIsNet: true });
  expect(buildPortfolioSummary([grossRent], today, d("10")).monthly_surplus).toBe("200.00");
  expect(buildPortfolioSummary([netRent], today, d("10")).monthly_surplus).toBe("300.00");
});

it("subtracts the default 4% rent loss before owner costs and payment", () => {
  const result = buildPortfolioSummary([property({ version: 2, balance: "100000.00", monthlyPayment: "500.00", monthlyOwnerCosts: "100.00", rentIsNet: false })], today);
  expect(result.monthly_surplus).toBe("360.00");
});

it("subtracts owner costs from net rent pools without applying rent loss again", () => {
  const result = buildPortfolioSummary([property({ version: 2, balance: "100000.00", monthlyPayment: "600.00", monthlyOwnerCosts: "100.00", rentIsNet: true })], today);
  expect(result.complete).toBe(true);
  expect(result.monthly_surplus).toBe("300.00");
});

it("subtracts owner costs from net rent in a low-rent reference case", () => {
  const result = buildPortfolioSummary([property({ version: 2, balance: "100000.00", monthlyPayment: "500.00", monthlyOwnerCosts: "100.00", rentIsNet: true }, false, "400.00")], today);
  expect(result.monthly_surplus).toBe("-200.00");
});

it("keeps net-rent surplus unknown when owner costs are missing", () => {
  const result = buildPortfolioSummary([property({ version: 2, balance: "100000.00", monthlyPayment: "600.00", monthlyOwnerCosts: null, rentIsNet: true })], today);
  expect(result.complete).toBe(false);
  expect(result.monthly_surplus).toBeNull();
  expect(result.missing).toContain("eigentuemerkosten");
});

it("reads legacy v1 balances but leaves surplus unknown when owner costs are absent", () => {
  const result = buildPortfolioSummary([property({ version: 1, balance: 100000, monthlyPayment: 600 })], today);
  expect(result.complete).toBe(false);
  expect(result.monthly_surplus).toBeNull();
  expect(result.total_debt).toBe("100000.00");
  expect(result.missing).toContain("eigentuemerkosten");
});

it("keeps missing v2 data unknown and excludes fully owner-occupied properties", () => {
  const incomplete = buildPortfolioSummary([property({ version: 2, balance: "100000.00", monthlyPayment: "600.00", monthlyOwnerCosts: null, rentIsNet: false })], today);
  expect(incomplete.monthly_surplus).toBeNull();
  expect(incomplete.missing).toContain("eigentuemerkosten");
  const ownerOccupied = buildPortfolioSummary([property(null, true)], today);
  expect(ownerOccupied.monthly_surplus).toBeNull();
  expect(ownerOccupied.missing).toContain("vermietete_immobilien");
});

it("rejects unknown candidate versions and additional fields", () => {
  expect(candidateSchema.safeParse({ format: "purchase-candidate", version: 2 }).success).toBe(false);
  expect(candidateSchema.safeParse({ format: "purchase-candidate", version: 1, extra: true }).success).toBe(false);
});

it("compares actual and target rent under both rate cases without changing source values", async () => {
  const example = await readFile(new URL("../../docs/examples/purchase-candidate-v1.json", import.meta.url), "utf8");
  const candidate = candidateSchema.parse(JSON.parse(example));
  const result = compareCandidate(candidate, {
    purchasePrice: d("400000"), scenarios: [{ kind: "BASE", transferTaxRate: d("5"), notaryRate: d("1.5"), registryRate: d("0.5"),
      brokerRate: d("0"), renovation: d("0"), otherCosts: d("0"), reserve: d("0"), equity: d("0"), annualRent: d("42000"),
      vacancyRate: d("3"), lossRate: d("0"), ownerCosts: d("0"), maintenance: d("5400"), loans: [{ label: "Synthetisch", principal: d("428000"),
        annualRate: d("4.6"), initialRepayment: d("2"), fixedMonths: 120, startsMonth: 1, extraPayments: [] }] }],
  });
  expect(result).toHaveLength(4);
  expect(result.map((row) => row.rent + ":" + row.stress)).toEqual(["actual_rent:normal", "actual_rent:stress", "target_rent:normal", "target_rent:stress"]);
  expect(result.every((row) => row.exceedsTolerance)).toBe(true);
  expect(candidate.results.actual_rent?.normal.monthly_cashflow).toBe("416.00");
});
