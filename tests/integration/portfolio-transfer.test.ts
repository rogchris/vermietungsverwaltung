import { afterAll, expect, it } from "vitest";
import { getDb } from "../../src/lib/db";
import { candidate, saveCandidate, takeoverCandidate } from "../../src/modules/portfolio-transfer/candidate-service";
import { convertProject } from "../../src/modules/acquisition/service";
import { saveBankFinancing } from "../../src/modules/properties/service";
import { berlinToday } from "../../src/modules/stammdaten/calendar";
import { masterDataFixture } from "../support/master-data-fixture";

const db = getDb();
afterAll(() => db.$disconnect());

const fixture = (candidateId: string) => ({
  format: "purchase-candidate", version: 1, candidate_id: candidateId,
  listing: { source: "Synthetisches Testportal", url: "https://example.invalid/listing", city: "Beispielstadt", state: "Baden-Württemberg", price: "200000.00", area_sqm: "120.00", unit_count: 3, year_built: 1980, actual_monthly_cold_rent: "1000.00", target_monthly_cold_rent: "1400.00", is_leasehold: false, quotes: { price: "Synthetischer Preis", city: "Synthetischer Ort" } },
  assumptions: { transfer_tax_rate: "5", notary_rate: "1.5", land_registry_rate: "0.5", broker_rate: "0", acquisition_cost_rate: "7", interest_rate: "4.5", stress_interest_rate: "5.5", repayment_rate: "2", maintenance_per_sqm_year: "12", management_rate: "0", vacancy_rate: "4", financing: { purchase_financing_rate: "1", acquisition_cost_financing_rate: "1", renovation_financing_rate: "1" }, origins: { profile: "synthetic-test" } },
  renovation: { amount: "0.00", kind: "estimated" },
  results: { actual_rent: { normal: { loan: "234000.00", monthly_debt_service: "1267.50", monthly_cashflow: "-427.50", maximum_cashflow_neutral_price: "126240.12" }, stress: { loan: "234000.00", monthly_debt_service: "1462.50", monthly_cashflow: "-622.50", maximum_cashflow_neutral_price: "100000.00" } }, target_rent: { normal: { loan: "234000.00", monthly_debt_service: "1267.50", monthly_cashflow: "-43.50", maximum_cashflow_neutral_price: "192494.61" }, stress: { loan: "234000.00", monthly_debt_service: "1462.50", monthly_cashflow: "-238.50", maximum_cashflow_neutral_price: "150000.00" } } },
  verdicts: { actual_rent: { normal: { self_supporting: false, supported_by_portfolio: true }, stress: { self_supporting: false, supported_by_portfolio: true } }, target_rent: { normal: { self_supporting: false, supported_by_portfolio: true }, stress: { self_supporting: false, supported_by_portfolio: true } } },
  open_points: [],
});

it("imports versioned candidates idempotently and creates only one project on repeated takeover", async () => {
  const user = await masterDataFixture();
  const candidateId = crypto.randomUUID();
  try {
    const data = fixture(candidateId);
    await saveCandidate(user.id, data);
    await saveCandidate(user.id, data);
    const before = await db.acquisitionCandidate.findUniqueOrThrow({ where: { candidateId } });
    expect(before.version).toBe(2);
    expect(before.payload).toEqual(data);
    const input = { candidateId, name: "Synthetischer Ankauf", street: "Testweg", houseNumber: "1", postalCode: "12345", type: "MULTI_FAMILY" as const, expectedAnnualRent: "12000.00" };
    const ids = await Promise.all([takeoverCandidate(user.id, input), takeoverCandidate(user.id, input)]);
    expect(ids[0]).toBe(ids[1]);
    expect(await db.acquisitionProject.count({ where: { id: ids[0] } })).toBe(1);
    const saved = await candidate(candidateId);
    expect(saved?.projectId).toBe(ids[0]);
    expect(saved?.data.listing.actual_monthly_cold_rent).toBe("1000.00");
    expect(saved?.project?.state).toBe("BW");
    const propertyId = await convertProject(user.id, ids[0], 0, berlinToday());
    await saveBankFinancing(user.id, propertyId, 0, {
      reportedOn: "2026-12-18", balance: "100000.00", monthlyPayment: "600.00",
      monthlyOwnerCosts: "100.00", rentIsNet: false, approximate: false,
    });
    expect(await db.property.findUniqueOrThrow({ where: { id: propertyId }, select: { bankFinancing: true, version: true } })).toEqual({
      bankFinancing: { version: 2, reportedOn: "2026-12-18", balance: "100000.00", monthlyPayment: "600.00", monthlyOwnerCosts: "100.00", rentIsNet: false, approximate: false },
      version: 1,
    });
  } finally { await user.dispose(); }
});
