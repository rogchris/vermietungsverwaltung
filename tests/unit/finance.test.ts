import { expect, it } from "vitest";
import { Prisma } from "../../src/generated/prisma/client";
import { balance, dueAmount, monthlyRent, receivableStatus } from "../../src/modules/finance/calculation";
import { expenseInput, paymentInput } from "../../src/modules/finance/validation";
import { financeView, financeViewQuery, receivableTone } from "../../src/modules/finance/presentation";
const d = (value: string) => new Prisma.Decimal(value);
const date = (value: string) => new Date(value);

it("berechnet 400,00 EUR Rest aus 900,00 EUR und 500,00 EUR", () => {
  const open = balance({ baseRent: d("800"), operating: d("100"), heating: d("0") }, d("500"));
  expect(open.toFixed(2)).toBe("400.00");
  expect(receivableStatus(open, d("500"), date("2026-01-03"), date("2026-01-04"), false)).toBe("Teilbezahlt · überfällig");
});

it("berechnet tagesanteilige Konditionen und rundet die Bestandteile genau einmal", () => {
  const term = (from: string, rent: string) => ({ effectiveFrom: date(from), baseRent: d(rent), operatingCosts: d("1"), heatingCosts: d("0") });
  const result = monthlyRent({ startsOn: date("2028-02-15"), endsOn: date("2028-02-28"), dueDay: 31,
    terms: [term("2028-02-15", "800.01"), term("2028-02-20", "850.02")] }, date("2028-02-01"));
  expect(result?.baseRent.toFixed(2)).toBe("401.73");
  expect(result?.operating.toFixed(2)).toBe("0.48");
  expect(result?.dueOn.toISOString().slice(0, 10)).toBe("2028-02-29");
});

it("bucht bei unbekannten Nebenkosten nur die Kaltmiete", () => {
  const result = monthlyRent({ startsOn: date("2026-12-01"), endsOn: null, dueDay: 1, terms: [{
    effectiveFrom: date("2026-12-01"), baseRent: d("700"), operatingCosts: null, heatingCosts: d("50"),
  }] }, date("2026-12-01"));
  expect([result?.baseRent.toFixed(2), result?.operating.toFixed(2), result?.heating.toFixed(2)]).toEqual(["700.00", "0.00", "0.00"]);
});

it.each(["0", "-1", "1.001", "10e2"])("lehnt ungültige Zahlungen ab (%s)", (amount) => {
  expect(paymentInput.safeParse({ id: crypto.randomUUID(), propertyId: crypto.randomUUID(), receivedOn: "2026-11-01", amount, note: "", allocations: [] }).success).toBe(false);
});

it("hebt Forderungsstatus farblich hervor und behandelt unbekannte Werte neutral", () => {
  const states = ["Bezahlt", "Offen", "Teilbezahlt", "Teilbezahlt · überfällig", "Überfällig", "Storniert", "Nach dem Stichtag gebucht"];
  expect(states.map(receivableTone)).toEqual(["success", "neutral", "warning", "danger", "danger", "muted", "muted"]);
  expect(receivableTone("constructor")).toBe("neutral");
  expect(receivableTone("Unbekannt")).toBe("neutral");
});

it("liest den Tab der Finanzübersicht und hängt ihn nur bei Bedarf an", () => {
  expect(financeView({ ansicht: "zahlungen" })).toBe("zahlungen");
  expect(financeView({ ansicht: "ausgaben" })).toBe("ausgaben");
  for (const value of [undefined, "", "constructor", ["zahlungen"], "ZAHLUNGEN"]) expect(financeView({ ansicht: value })).toBe("forderungen");
  expect(financeViewQuery("?monat=2026-12", "forderungen")).toBe("?monat=2026-12");
  expect(financeViewQuery("?monat=2026-12&zeitraum=jahr", "ausgaben")).toBe("?monat=2026-12&zeitraum=jahr&ansicht=ausgaben");
});

it("verlangt eine Kostenart für Betriebskosten", () => {
  const base = { id: crypto.randomUUID(), propertyId: crypto.randomUUID(), unitId: "", paidOn: "2026-03-01", amount: "120", description: "Synthetisch", vendor: "" };
  expect(expenseInput.safeParse({ ...base, category: "OPERATING" }).success).toBe(false);
  expect(expenseInput.safeParse({ ...base, category: "OPERATING", operatingCostType: "WATER" }).success).toBe(true);
  expect(expenseInput.safeParse({ ...base, category: "OPERATING", operatingCostType: "OTHER" }).success).toBe(false);
  expect(expenseInput.safeParse({ ...base, category: "OPERATING", operatingCostType: "OTHER", operatingCostNote: "Dachrinnenreinigung" }).success).toBe(true);
  const other = expenseInput.parse({ ...base, category: "MAINTENANCE", operatingCostType: "WATER" });
  expect(other.operatingCostType).toBeUndefined();
});

it("rechnet Nachzahlungsbeträge in dueAmount ein", () => {
  expect(dueAmount({ baseRent: d("0"), operating: d("0"), heating: d("0"), settlementAmount: d("42.10") }).toFixed(2)).toBe("42.10");
  expect(dueAmount({ baseRent: d("800"), operating: d("100"), heating: d("50") }).toFixed(2)).toBe("950.00");
});
