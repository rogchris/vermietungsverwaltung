import { expect, it } from "vitest";
import { Prisma } from "../../src/generated/prisma/client";
import type { ChargeMode, OperatingCostType } from "../../src/generated/prisma/enums";
import { advanceShare, settlementDeadline, settlementDraft, type DraftInput } from "../../src/modules/settlement/calculation";

const d = (value: string) => new Prisma.Decimal(value);
const day = (value: string) => new Date(value + "T00:00:00.000Z");
let counter = 0;

type LeaseOptions = { terms?: [string, ChargeMode, ChargeMode?][]; persons?: [string, number][] };
function lease(unitId: string, startsOn: string, endsOn: string | null = null, options: LeaseOptions = {}): DraftInput["leases"][number] {
  const terms = options.terms ?? [["1990-01-01", "ADVANCE"]];
  return { id: "L" + ++counter, unitId, startsOn: day(startsOn), endsOn: endsOn ? day(endsOn) : null, parties: ["Erika Muster"],
    terms: terms.map(([from, operatingMode, heatingMode]) => ({ effectiveFrom: day(from), operatingMode, heatingMode: heatingMode ?? "NONE" })),
    occupancy: (options.persons ?? []).map(([from, persons]) => ({ effectiveFrom: day(from), persons })) };
}
const cost = (costType: OperatingCostType | null, amount: string, unitId: string | null = null, note: string | null = null) =>
  ({ id: "E" + ++counter, amount: d(amount), costType, note, unitId });
function input(values: Partial<DraftInput>): DraftInput {
  return { year: 2025, units: [{ id: "A", label: "A", livingArea: d("50") }, { id: "B", label: "B", livingArea: d("150") }],
    leases: [], expenses: [], keys: {}, heating: {}, advances: {}, ...values };
}
const amounts = (draft: ReturnType<typeof settlementDraft>, index = 0) => draft.statements[index].lines.map((line) => line.amount.toFixed(2));

it("verteilt nach Wohnfläche und lässt Leerstand beim Vermieter", () => {
  const draft = settlementDraft(input({ leases: [lease("A", "2020-01-01")], expenses: [cost("WATER", "1000")] }));
  expect(amounts(draft)).toEqual(["250.00"]);
  expect(draft.landlordShare.toFixed(2)).toBe("750.00");
  expect(draft.blockers).toEqual([]);
});

it("teilt bei Mieterwechsel tagesgenau und ergibt mit Leerstand die volle Summe", () => {
  const draft = settlementDraft(input({ leases: [lease("A", "2020-01-01", "2025-04-30"), lease("A", "2025-06-01")], expenses: [cost("WATER", "1000")] }));
  expect(draft.statements.map((s) => s.days)).toEqual([120, 214]);
  expect([amounts(draft, 0), amounts(draft, 1)]).toEqual([["82.19"], ["146.57"]]);
  expect(draft.landlordShare.toFixed(2)).toBe("771.24");
});

it("rechnet im Schaltjahr mit 366 Tagen", () => {
  const draft = settlementDraft(input({ year: 2024, leases: [lease("A", "2020-01-01")], expenses: [cost("WATER", "1000")] }));
  expect(draft.daysInYear).toBe(366);
  expect(amounts(draft)).toEqual(["250.00"]);
});

it("rechnet nur Tage mit Vorauszahlung ab", () => {
  const draft = settlementDraft(input({ leases: [lease("A", "2020-01-01", null, { terms: [["2020-01-01", "FLAT_RATE"], ["2025-07-01", "ADVANCE"]] })], expenses: [cost("WATER", "1000")] }));
  expect(amounts(draft)).toEqual(["126.02"]);
  expect(draft.statements[0].days).toBe(365);
});

it("verteilt nach Personen, direkt und Heizkosten laut Messdienst", () => {
  const a = lease("A", "2020-01-01", null, { terms: [["2020-01-01", "ADVANCE", "ADVANCE"]], persons: [["2020-01-01", 2]] });
  const b = lease("B", "2020-01-01", null, { persons: [["2020-01-01", 3]] });
  const draft = settlementDraft(input({ leases: [a, b], keys: { WASTE: "PERSONS" }, heating: { [a.id]: d("410") },
    expenses: [cost("WASTE", "500"), cost("WATER", "80", "B"), cost("HEATING", "450")] }));
  const lines = (index: number) => Object.fromEntries(draft.statements[index].lines.map((line) => [line.costType, line.amount.toFixed(2)]));
  expect(lines(0)).toEqual({ WASTE: "200.00", HEATING: "410.00" });
  expect(lines(1)).toEqual({ WATER: "80.00", WASTE: "300.00" });
  expect(draft.heatingDifference?.toFixed(2)).toBe("40.00");
  expect(draft.landlordShare.toFixed(2)).toBe("40.00");
});

it("rundet ab, sodass Mieter nie mehr als die Gesamtkosten tragen", () => {
  const units = ["X", "Y", "Z"].map((id) => ({ id, label: id, livingArea: d("10") }));
  const draft = settlementDraft(input({ units, leases: units.map((unit) => lease(unit.id, "2020-01-01")), expenses: [cost("WATER", "100")] }));
  expect(draft.statements.map((s) => s.lines[0].amount.toFixed(2))).toEqual(["33.33", "33.33", "33.33"]);
  expect(draft.landlordShare.toFixed(2)).toBe("0.01");
});

it("blockiert bei fehlender Kostenart, fehlenden Personen oder fehlenden Heizkosten", () => {
  const a = lease("A", "2020-01-01", null, { terms: [["2020-01-01", "ADVANCE", "ADVANCE"]] });
  const draft = settlementDraft(input({ leases: [a], keys: { WASTE: "PERSONS" }, expenses: [cost(null, "10"), cost("WASTE", "20")] }));
  expect(draft.blockers).toEqual(expect.arrayContaining(["1 Betriebskostenausgaben ohne Kostenart.", "Personenzahl für A fehlt.", "Heizkosten für A fehlen."]));
});

it("blockiert direkte Zuordnung ohne Einheit", () => {
  const draft = settlementDraft(input({ leases: [lease("A", "2020-01-01")], keys: { GARDEN: "DIRECT" }, expenses: [cost("GARDEN", "90")] }));
  expect(draft.blockers).toContain("Gartenpflege ist direkt zuzuordnen, die Ausgabe hat aber keine Einheit.");
});

it("verwendet bei Sonstige die Bezeichnung der Ausgabe", () => {
  const draft = settlementDraft(input({ leases: [lease("A", "2020-01-01")], expenses: [cost("OTHER", "40", null, "Dachrinnenreinigung")] }));
  expect(draft.statements[0].lines[0].label).toBe("Dachrinnenreinigung");
});

it("berechnet Nachzahlung und Guthaben aus Vorauszahlungen", () => {
  const a = lease("A", "2020-01-01");
  const draft = settlementDraft(input({ leases: [a], expenses: [cost("WATER", "1000")], advances: { [a.id]: { operating: d("300"), heating: d("120") } } }));
  expect(draft.statements[0].totalCosts.toFixed(2)).toBe("250.00");
  expect(draft.statements[0].advances.toFixed(2)).toBe("300.00");
  expect(draft.statements[0].result.toFixed(2)).toBe("-50.00");
});

it("meldet einen leeren Entwurf ohne Vorauszahlungen", () => {
  const draft = settlementDraft(input({ leases: [lease("A", "2020-01-01", null, { terms: [["2020-01-01", "FLAT_RATE"]] })], expenses: [cost("WATER", "10")] }));
  expect(draft.statements).toEqual([]);
  expect(draft.warnings).toContain("Kein Mietverhältnis mit Vorauszahlungen in diesem Jahr.");
});

it("nennt die Abrechnungsfrist", () => {
  expect(settlementDeadline(2026).toISOString().slice(0, 10)).toBe("2027-12-31");
});

it("rechnet bei Wechsel von Pauschale zu Vorauszahlung nur die Vorauszahlungsmonate an", () => {
  const a = lease("A", "2020-01-01", null, { terms: [["2020-01-01", "FLAT_RATE", "FLAT_RATE"], ["2025-07-01", "ADVANCE", "ADVANCE"]] });
  const receivables = Array.from({ length: 12 }, (_, month) => ({ period: new Date(Date.UTC(2025, month, 1)), operating: d("100"), heating: d("50") }));
  const terms = a.terms.map((term) => ({ ...term, operatingCosts: d("100"), heatingCosts: d("50") }));
  const share = advanceShare({ ...a, terms }, receivables);
  expect([share.operating.toFixed(2), share.heating.toFixed(2)]).toEqual(["600.00", "300.00"]);
});

it("rechnet Heizkosten laut Messdienst nur anteilig für Vorauszahlungstage ab", () => {
  const a = lease("A", "2020-01-01", null, { terms: [["2020-01-01", "ADVANCE", "FLAT_RATE"], ["2025-07-01", "ADVANCE", "ADVANCE"]] });
  const draft = settlementDraft(input({ leases: [a], heating: { [a.id]: d("365") } }));
  const heating = draft.statements[0].lines.find((line) => line.costType === "HEATING");
  expect(heating?.amount.toFixed(2)).toBe("184.00");
});

it("blockiert den Personenschlüssel, wenn einem Mietverhältnis ohne Abrechnung die Personenzahl fehlt", () => {
  const a = lease("A", "2020-01-01", null, { persons: [["2020-01-01", 2]] });
  const b = lease("B", "2020-01-01", null, { terms: [["2020-01-01", "FLAT_RATE"]] });
  const draft = settlementDraft(input({ leases: [a, b], keys: { WASTE: "PERSONS" }, expenses: [cost("WASTE", "500")] }));
  expect(draft.blockers).toContain("Personenzahl für B fehlt.");
});
