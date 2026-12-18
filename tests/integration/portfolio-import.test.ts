import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, expect, it } from "vitest";
import { getDb } from "../../src/lib/db";
import { generateReceivables } from "../../src/modules/finance/service";
import { completeRentCondition } from "../../src/modules/leases/service";
import { planPortfolioImport, importPortfolio } from "../../src/modules/portfolio-transfer/portfolio-import";
import { portfolioImportFileSchema } from "../../src/modules/portfolio-transfer/portfolio-import-schema";
import { saveProperty } from "../../src/modules/properties/service";
import { propertyInput } from "../../src/modules/properties/validation";
import { saveUnit } from "../../src/modules/rental-units/service";
import { unitInput } from "../../src/modules/rental-units/validation";
import { settlementDraft } from "../../src/modules/settlement/calculation";
import { loadDraftInput } from "../../src/modules/settlement/loader";
import { finalizeSettlement } from "../../src/modules/settlement/service";
import { masterDataFixture } from "../support/master-data-fixture";

const db = getDb();
afterAll(() => db.$disconnect());

it("imports once, starts receivables at the explicit date, and rejects an existing lease", async () => {
  const fixture = await masterDataFixture();
  const propertyId = randomUUID();
  const unitId = randomUUID();
  try {
    await saveProperty(fixture.id, propertyId, propertyInput.parse({
      name: fixture.prefix, street: "Testweg", houseNumber: "1", postalCode: "00000", city: "Testort",
      state: "HE", type: "MULTI_FAMILY", builtYear: "", landArea: "", livingArea: "80",
      purchaseDate: "", purchasePrice: "", description: "",
    }));
    await saveUnit(fixture.id, propertyId, unitId, unitInput.parse({
      label: "WE 1", floor: "", livingArea: "80", rooms: "2", use: "RESIDENTIAL",
      status: "VACANT", features: "", parkingSpaces: "0",
    }));
    const data = portfolioImportFileSchema.parse({
      format: "portfolio-import", version: 1, importId: randomUUID(),
      properties: [{ id: propertyId, bankFinancing: {
        reportedOn: "2020-01-01", balance: "100000.00", monthlyPayment: "600.00",
        monthlyOwnerCosts: "100.00", rentIsNet: false, approximate: false,
      }, valuations: [{ on: "2020-01-01", amount: "200000.00", source: "Synthetische Bewertung" }] }],
      leases: [{ propertyId, unitLabel: "WE 1", lease: {
        startsOn: "2000-01-01", startApproximate: true, endsOn: null, receivablesFrom: "2000-03-01", rentModel: "FIXED",
        dueDay: 3, deposit: null, depositTerms: "", terms: [
          { effectiveFrom: "2000-01-01", baseRent: "1000.00", operatingCosts: null, operatingMode: "ADVANCE", heatingCosts: null, heatingMode: "ADVANCE" },
          { effectiveFrom: "2000-02-01", baseRent: "1100.00", operatingCosts: null, operatingMode: "ADVANCE", heatingCosts: null, heatingMode: "ADVANCE" },
        ],
      } }],
    });
    const plan = await planPortfolioImport(data);
    expect(plan.alreadyImported).toBe(false);
    expect(await db.lease.count({ where: { unitId } })).toBe(0);
    const directory = mkdtempSync(join(tmpdir(), "portfolio-import-test-"));
    try {
      const file = join(directory, "synthetic.json");
      writeFileSync(file, JSON.stringify(data));
      const output = execFileSync(process.execPath, ["--import", "tsx", "scripts/import-portfolio.ts", "--file", file, "--dry-run"], {
        cwd: process.cwd(), env: process.env, encoding: "utf8",
      });
      expect(JSON.parse(output)).toMatchObject({ mode: "dry-run", alreadyImported: false });
      expect(await db.lease.count({ where: { unitId } })).toBe(0);
    } finally { rmSync(directory, { recursive: true, force: true }); }
    expect((await importPortfolio(fixture.id, data)).status).toBe("imported");
    expect((await importPortfolio(fixture.id, data)).status).toBe("already-imported");
    expect(await db.lease.count({ where: { unitId } })).toBe(1);
    expect(await db.lease.findFirstOrThrow({ where: { unitId }, select: { startApproximate: true } })).toEqual({ startApproximate: true });
    expect(await db.tenant.count({ where: { leases: { some: { lease: { unitId } } } } })).toBe(1);
    expect(await generateReceivables(fixture.id, new Date("2000-01-01"), propertyId)).toBe(0);
    expect(await generateReceivables(fixture.id, new Date("2000-02-01"), propertyId)).toBe(0);
    expect(await generateReceivables(fixture.id, new Date("2000-03-01"), propertyId)).toBe(1);
    const savedLease = await db.lease.findFirstOrThrow({ where: { unitId }, include: { terms: true } });
    expect(savedLease.deposit).toBeNull();
    expect(savedLease.terms.every((term) => term.operatingCosts === null && term.heatingCosts === null)).toBe(true);
    const due = await db.rentReceivable.findFirstOrThrow({ where: { lease: { unitId } } });
    expect([due.baseRent.toFixed(2), due.operating.toFixed(2), due.heating.toFixed(2)]).toEqual(["1100.00", "0.00", "0.00"]);
    expect(settlementDraft(await loadDraftInput(propertyId, 2000)).blockers).toContain("Nebenkosten für WE 1 sind unbekannt.");
    await expect(finalizeSettlement(fixture.id, propertyId, 2000)).rejects.toThrow("offene Punkte");
    const firstCondition = savedLease.terms.find((term) => term.effectiveFrom.toISOString().startsWith("2000-01-01"))!;
    await completeRentCondition(fixture.id, savedLease.id, firstCondition.id, savedLease.version, { operatingCosts: "100", heatingCosts: "0" });
    const completed = await db.rentCondition.findUniqueOrThrow({ where: { id: firstCondition.id }, select: { operatingCosts: true, heatingCosts: true } });
    expect([completed.operatingCosts?.toFixed(2), completed.heatingCosts?.toFixed(2)]).toEqual(["100.00", "0.00"]);
    await expect(completeRentCondition(fixture.id, savedLease.id, firstCondition.id, savedLease.version + 1, { operatingCosts: "999" }))
      .rejects.toThrow("Keine offenen Nebenkosten");
    await expect(importPortfolio(fixture.id, { ...data, importId: randomUUID() })).rejects.toThrow("bereits ein Mietvertrag");
    expect(await db.lease.count({ where: { unitId } })).toBe(1);
  } finally { await fixture.dispose(); }
});
