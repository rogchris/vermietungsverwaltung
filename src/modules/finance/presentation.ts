import { berlinToday } from "@/modules/stammdaten/calendar";
import { financeFilter } from "./validation";

export const categories = {
  MAINTENANCE: "Instandhaltung", INSURANCE: "Versicherung", MANAGEMENT: "Verwaltung", FINANCING: "Finanzierung",
  OPERATING: "Betriebskosten", MODERNIZATION: "Modernisierung", OTHER: "Sonstige Kosten",
} as const;

// Kostenarten nach § 2 BetrKV. Heizung umfasst Heizung und Warmwasser (Nr. 4–6).
export const operatingCostTypes = {
  PROPERTY_TAX: "Grundsteuer", WATER: "Wasserversorgung", SEWAGE: "Entwässerung", HEATING: "Heizung und Warmwasser",
  ELEVATOR: "Aufzug", STREET_CLEANING: "Straßenreinigung", WASTE: "Müllbeseitigung", BUILDING_CLEANING: "Gebäudereinigung und Ungezieferbekämpfung",
  GARDEN: "Gartenpflege", LIGHTING: "Beleuchtung", CHIMNEY: "Schornsteinreinigung", INSURANCE: "Sach- und Haftpflichtversicherung",
  CARETAKER: "Hauswart", ANTENNA_CABLE: "Antenne / Breitbandnetz", LAUNDRY: "Einrichtungen der Wäschepflege", OTHER: "Sonstige Betriebskosten",
} as const;

export const allocationKeys = { AREA: "Wohnfläche", UNITS: "Anzahl Einheiten", PERSONS: "Personen", DIRECT: "Direkt zugeordnet" } as const;

export function financeSelection(params: Record<string, unknown>) {
  const fallback = berlinToday().toISOString().slice(0, 7);
  const month = typeof params.monat === "string" ? params.monat : fallback;
  const parsed = financeFilter.safeParse({ period: month, propertyId: params.objekt ?? "", scope: params.zeitraum ?? "monat" });
  const { period, propertyId, scope } = parsed.success ? parsed.data : financeFilter.parse({ period: fallback, propertyId: "", scope: "monat" });
  const selected = period.toISOString().slice(0, 7);
  const start = new Date(period);
  if (scope === "jahr") start.setUTCMonth(0);
  return { selected, start, propertyId, scope, months: scope === "jahr" ? 12 : 1,
    query: "?monat=" + selected + (propertyId ? "&objekt=" + propertyId : "") + (scope === "jahr" ? "&zeitraum=jahr" : "") };
}

const receivableTones = {
  Bezahlt: "success", Offen: "neutral", Teilbezahlt: "warning", "Teilbezahlt · überfällig": "danger", Überfällig: "danger",
  Storniert: "muted", "Nach dem Stichtag gebucht": "muted",
} as const;

// Ordnet dem Forderungsstatus eine Hervorhebung zu. Unbekannte Werte bleiben neutral statt still als bezahlt zu erscheinen.
export function receivableTone(status: string) {
  return Object.hasOwn(receivableTones, status) ? receivableTones[status as keyof typeof receivableTones] : "neutral";
}

export const financeViews = { forderungen: "Forderungen", zahlungen: "Zahlungen", ausgaben: "Ausgaben" } as const;
export type FinanceView = keyof typeof financeViews;

// Liest den Tab der Finanzübersicht. Unbekannte Werte führen auf die Forderungen statt auf eine leere Seite.
export function financeView(params: Record<string, unknown>): FinanceView {
  const value = params.ansicht;
  return typeof value === "string" && Object.hasOwn(financeViews, value) ? value as FinanceView : "forderungen";
}

export function financeViewQuery(query: string, view: FinanceView) {
  return view === "forderungen" ? query : query + "&ansicht=" + view;
}
