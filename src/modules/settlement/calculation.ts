import { Prisma } from "@/generated/prisma/client";
import type { AllocationKey, ChargeMode, OperatingCostType } from "@/generated/prisma/enums";
import { allocationKeys, operatingCostTypes } from "@/modules/finance/presentation";

type Decimal = Prisma.Decimal;
const zero = new Prisma.Decimal(0);
const DAY = 86_400_000;

export type DraftInput = {
  year: number;
  units: { id: string; label: string; livingArea: Decimal }[];
  leases: { id: string; unitId: string; startsOn: Date; endsOn: Date | null; parties: string[];
    terms: { effectiveFrom: Date; operatingMode: ChargeMode; heatingMode: ChargeMode }[];
    occupancy: { effectiveFrom: Date; persons: number }[] }[];
  expenses: { id: string; amount: Decimal; costType: OperatingCostType | null; note: string | null; unitId: string | null }[];
  keys: Partial<Record<OperatingCostType, AllocationKey>>;
  heating: Record<string, Decimal>;
  advances: Record<string, { operating: Decimal; heating: Decimal }>;
  missingCharges?: { leaseId: string; unitId: string }[];
};
export type DraftLine = { costType: OperatingCostType; label: string; key: AllocationKey | null; totalAmount: Decimal; basis: string; share: string; amount: Decimal };
export type DraftStatement = { leaseId: string; unitId: string; parties: string[]; days: number; lines: DraftLine[];
  totalCosts: Decimal; advances: Decimal; result: Decimal };
export type Draft = { year: number; daysInYear: number;
  costs: { costType: OperatingCostType; label: string; key: AllocationKey | null; total: Decimal }[];
  statements: DraftStatement[]; landlordShare: Decimal; heatingDifference: Decimal | null;
  blockers: string[]; warnings: string[] };

type Interval = [number, number];
type Lease = DraftInput["leases"][number];

const order = Object.keys(operatingCostTypes) as OperatingCostType[];
const number = (value: Decimal | number, places = 2) => new Prisma.Decimal(value).toFixed(places).replace(".", ",").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
const length = (intervals: Interval[]) => intervals.reduce((sum, [from, to]) => sum + (to - from) / DAY, 0);
const overlap = (a: Interval[], b: Interval[]) => a.flatMap(([from, to]) => b.flatMap(([start, end]): Interval[] =>
  Math.max(from, start) < Math.min(to, end) ? [[Math.max(from, start), Math.min(to, end)]] : []));

// Tagesgenaue Intervalle [Beginn, Ende) innerhalb des Jahres. Das Vertragsende zählt als belegter Tag.
function contract(lease: Lease, year: Interval): Interval[] {
  const from = Math.max(year[0], +lease.startsOn);
  const to = Math.min(year[1], lease.endsOn ? +lease.endsOn + DAY : year[1]);
  return from < to ? [[from, to]] : [];
}

function advanceIntervals(lease: Lease, year: Interval, part: "operatingMode" | "heatingMode"): Interval[] {
  const terms = [...lease.terms].sort((a, b) => +a.effectiveFrom - +b.effectiveFrom);
  const advance = terms.flatMap((term, index): Interval[] => term[part] === "ADVANCE"
    ? [[+term.effectiveFrom, +(terms[index + 1]?.effectiveFrom ?? year[1])]] : []);
  return overlap(contract(lease, year), advance);
}

// Personenzahl je Zeitabschnitt. Liefert die Personentage und ob jeder Tag des Zeitraums abgedeckt ist.
function personDays(lease: Lease, intervals: Interval[], yearEnd: number) {
  const rows = [...lease.occupancy].sort((a, b) => +a.effectiveFrom - +b.effectiveFrom);
  let days = 0, covered = 0;
  rows.forEach((row, index) => {
    const part = overlap(intervals, [[+row.effectiveFrom, +(rows[index + 1]?.effectiveFrom ?? yearEnd)]]);
    days += length(part) * row.persons;
    covered += length(part);
  });
  return { days, complete: covered === length(intervals) };
}

type Group = { costType: OperatingCostType; label: string; key: AllocationKey; unitId: string | null; total: Decimal };

export function settlementDraft(input: DraftInput): Draft {
  const year: Interval = [Date.UTC(input.year, 0, 1), Date.UTC(input.year + 1, 0, 1)];
  const daysInYear = (year[1] - year[0]) / DAY;
  const blockers = new Set<string>();
  const warnings: string[] = [];
  const unitLabel = (id: string) => input.units.find((unit) => unit.id === id)?.label ?? "Einheit";
  for (const row of input.missingCharges ?? []) blockers.add(`Nebenkosten für ${unitLabel(row.unitId)} sind unbekannt.`);
  const blockedLeases = new Set((input.missingCharges ?? []).map((row) => row.leaseId));

  const missing = input.expenses.filter((row) => !row.costType).length;
  if (missing) blockers.add(`${missing} Betriebskostenausgaben ohne Kostenart.`);

  const groups = new Map<string, Group>();
  let heatingTotal = zero;
  for (const row of input.expenses) {
    if (!row.costType) continue;
    if (row.costType === "HEATING") { heatingTotal = heatingTotal.plus(row.amount); continue; }
    const label = row.costType === "OTHER" && row.note ? row.note : operatingCostTypes[row.costType];
    const key = row.unitId ? "DIRECT" : input.keys[row.costType] ?? "AREA";
    if (key === "DIRECT" && !row.unitId) blockers.add(`${operatingCostTypes[row.costType]} ist direkt zuzuordnen, die Ausgabe hat aber keine Einheit.`);
    const id = [row.costType, label, key, row.unitId ?? ""].join("|");
    const group = groups.get(id) ?? { costType: row.costType, label, key, unitId: row.unitId, total: zero };
    group.total = group.total.plus(row.amount);
    groups.set(id, group);
  }
  const sorted = [...groups.values()].sort((a, b) => order.indexOf(a.costType) - order.indexOf(b.costType) || a.label.localeCompare(b.label, "de"));

  const totalArea = input.units.reduce((sum, unit) => sum.plus(unit.livingArea), zero);
  const personDenominator = input.leases.reduce((sum, lease) => sum + personDays(lease, contract(lease, year), year[1]).days, 0);
  if (sorted.some((group) => group.key === "PERSONS")) {
    for (const lease of input.leases) {
      const days = contract(lease, year);
      if (length(days) && !personDays(lease, days, year[1]).complete) blockers.add(`Personenzahl für ${unitLabel(lease.unitId)} fehlt.`);
    }
  }
  const leases = [...input.leases].sort((a, b) => unitLabel(a.unitId).localeCompare(unitLabel(b.unitId), "de") || +a.startsOn - +b.startsOn);
  const statements: DraftStatement[] = [];

  for (const lease of leases) {
    if (blockedLeases.has(lease.id)) continue;
    const operating = advanceIntervals(lease, year, "operatingMode");
    const heating = advanceIntervals(lease, year, "heatingMode");
    if (!operating.length && !heating.length) continue;
    const unit = input.units.find((row) => row.id === lease.unitId);
    const opDays = length(operating);
    const lines: DraftLine[] = [];
    if (opDays > 0) {
      for (const group of sorted) {
        if (group.key === "DIRECT" && group.unitId !== lease.unitId) continue;
        let numerator: Decimal, denominator: Decimal, basis: string, share: string;
        if (group.key === "DIRECT") {
          numerator = new Prisma.Decimal(opDays); denominator = new Prisma.Decimal(daysInYear);
          basis = `${opDays} von ${daysInYear} Tagen`; share = "direkt zugeordnet";
        } else if (group.key === "PERSONS") {
          const persons = personDays(lease, operating, year[1]);
          if (!persons.complete) blockers.add(`Personenzahl für ${unitLabel(lease.unitId)} fehlt.`);
          if (!personDenominator) { blockers.add(`Für ${group.label} fehlen Personenzahlen.`); continue; }
          numerator = new Prisma.Decimal(persons.days); denominator = new Prisma.Decimal(personDenominator);
          basis = `${number(persons.days, 0)} Personentage`; share = `${number(persons.days, 0)} / ${number(personDenominator, 0)} Personentage`;
        } else if (group.key === "UNITS") {
          numerator = new Prisma.Decimal(opDays); denominator = new Prisma.Decimal(input.units.length * daysInYear);
          basis = `1 Einheit · ${opDays} Tage`; share = `1 / ${input.units.length} Einheiten`;
        } else {
          const area = unit?.livingArea ?? zero;
          numerator = area.times(opDays); denominator = totalArea.times(daysInYear);
          basis = `${number(area)} m² · ${opDays} Tage`; share = `${number(area)} / ${number(totalArea)} m²`;
        }
        if (denominator.isZero()) continue;
        const amount = group.total.times(numerator).div(denominator).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN);
        lines.push({ costType: group.costType, label: group.label, key: group.key, totalAmount: group.total, basis, share, amount });
      }
    }
    if (heating.length) {
      const amount = input.heating[lease.id];
      if (!amount) blockers.add(`Heizkosten für ${unitLabel(lease.unitId)} fehlen.`);
      else {
        // Der Messdienstbetrag gilt für die ganze Vertragszeit im Jahr. Abgerechnet wird nur der Anteil der Vorauszahlungstage.
        const contractDays = length(contract(lease, year));
        const heatDays = length(heating);
        lines.push({ costType: "HEATING", label: operatingCostTypes.HEATING, key: null, totalAmount: heatingTotal,
          basis: "laut Abrechnung des Messdienstes", share: `${heatDays} von ${contractDays} Tagen`,
          amount: amount.times(heatDays).div(contractDays).toDecimalPlaces(2, Prisma.Decimal.ROUND_DOWN) });
      }
    }
    const paid = input.advances[lease.id];
    const advances = (opDays > 0 ? paid?.operating ?? zero : zero).plus(heating.length ? paid?.heating ?? zero : zero);
    const totalCosts = lines.reduce((sum, line) => sum.plus(line.amount), zero);
    statements.push({ leaseId: lease.id, unitId: lease.unitId, parties: lease.parties, days: length(contract(lease, year)),
      lines, totalCosts, advances, result: totalCosts.minus(advances) });
  }

  if (!statements.length) warnings.push("Kein Mietverhältnis mit Vorauszahlungen in diesem Jahr.");
  const heatingCharged = Object.values(input.heating).reduce((sum, value) => sum.plus(value), zero);
  const allCosts = sorted.reduce((sum, group) => sum.plus(group.total), heatingTotal);
  const charged = statements.reduce((sum, statement) => sum.plus(statement.totalCosts), zero);
  const costs: Draft["costs"] = sorted.map((group) => ({ costType: group.costType, label: group.key === "DIRECT" ? `${group.label} (${unitLabel(group.unitId!)})` : group.label,
    key: group.key, total: group.total }));
  if (!heatingTotal.isZero()) costs.push({ costType: "HEATING", label: operatingCostTypes.HEATING, key: null, total: heatingTotal });
  return { year: input.year, daysInYear, costs, statements, landlordShare: allCosts.minus(charged),
    heatingDifference: heatingTotal.isZero() && heatingCharged.isZero() ? null : heatingTotal.minus(heatingCharged),
    blockers: [...blockers], warnings };
}

type AmountTerm = { effectiveFrom: Date; operatingMode: ChargeMode; heatingMode: ChargeMode; operatingCosts: Decimal | null; heatingCosts: Decimal | null };

// Anteil der gebuchten Monatsforderungen, der auf Vorauszahlungstage entfällt. Pauschalen werden nicht angerechnet.
// Je Monat wird der gebuchte Betrag im Verhältnis der Tagesbeträge mit und ohne Vorauszahlung geteilt; so bleiben Korrekturen erhalten.
export function advanceShare(lease: { startsOn: Date; endsOn: Date | null; terms: AmountTerm[] }, receivables: { period: Date; operating: Decimal; heating: Decimal }[]) {
  const terms = [...lease.terms].sort((a, b) => +a.effectiveFrom - +b.effectiveFrom);
  const part = (row: { period: Date }, amount: Decimal, mode: "operatingMode" | "heatingMode", costs: "operatingCosts" | "heatingCosts") => {
    const start = Date.UTC(row.period.getUTCFullYear(), row.period.getUTCMonth(), 1);
    const end = Date.UTC(row.period.getUTCFullYear(), row.period.getUTCMonth() + 1, 1);
    const occupied: Interval[] = [[Math.max(start, +lease.startsOn), Math.min(end, lease.endsOn ? +lease.endsOn + DAY : end)]];
    let all = zero, advance = zero;
    terms.forEach((term, index) => {
      const days = length(overlap(occupied, [[+term.effectiveFrom, +(terms[index + 1]?.effectiveFrom ?? end)]]));
      const cost = term[costs];
      if (cost === null) throw new Error("Nebenkosten sind unbekannt.");
      const weight = cost.times(days);
      all = all.plus(weight);
      if (term[mode] === "ADVANCE") advance = advance.plus(weight);
    });
    return all.isZero() ? zero : amount.times(advance).div(all);
  };
  const operating = receivables.reduce((sum, row) => sum.plus(part(row, row.operating, "operatingMode", "operatingCosts")), zero);
  const heating = receivables.reduce((sum, row) => sum.plus(part(row, row.heating, "heatingMode", "heatingCosts")), zero);
  return { operating: operating.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP), heating: heating.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP) };
}

export const keyLabel = (key: AllocationKey | null) => key ? allocationKeys[key] : "laut Messdienst";

export function settlementDeadline(year: number) {
  return new Date(Date.UTC(year + 1, 11, 31));
}
