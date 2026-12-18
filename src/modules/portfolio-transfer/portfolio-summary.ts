import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { berlinToday } from "@/modules/stammdaten/calendar";
import { getDb } from "@/lib/db";

const D = Prisma.Decimal;
const moneyText = (value: Prisma.Decimal | null) => value?.toFixed(2) ?? null;
const summaryMoney = z.string().regex(/^-?\d+\.\d{2}$/).nullable();
export const portfolioSummarySchema = z.strictObject({
  format: z.literal("portfolio-summary"), version: z.literal(1), as_of: z.iso.date(),
  complete: z.boolean(), missing: z.array(z.string()), monthly_surplus: summaryMoney, total_debt: summaryMoney, total_value: summaryMoney,
}).superRefine((summary, context) => {
  const amounts = [summary.monthly_surplus, summary.total_debt, summary.total_value];
  if (summary.complete && (summary.missing.length > 0 || amounts.some((item) => item == null))) context.addIssue({ code: "custom", message: "Vollständige Summen benötigen alle Beträge und keine offenen Angaben." });
  if (!summary.complete && (summary.missing.length === 0 || summary.monthly_surplus != null)) context.addIssue({ code: "custom", message: "Unvollständige Summen benötigen offene Angaben und einen unbekannten Überschuss." });
});
const add = (a: Prisma.Decimal, b: Prisma.Decimal) => a.plus(b);
const legacyAmount = (value: unknown) => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return null;
  return new D(String(value));
};
const decimalAmount = (value: unknown) => {
  if (typeof value !== "string" || !/^\d+\.\d{2}$/.test(value)) return null;
  return new D(value);
};

export type PortfolioProperty = {
  bankFinancing: unknown;
  purchaseDate: Date | null;
  units: { status: string; features: string; leases: { startsOn: Date; endsOn: Date | null; terms: { effectiveFrom: Date; baseRent: Prisma.Decimal }[] }[] }[];
  valuations: { amount: Prisma.Decimal }[];
};

export function buildPortfolioSummary(properties: PortfolioProperty[], asOf: Date, rentLossRate = new D("4")) {
  const missing = new Set<string>();
  let debt = new D(0), value = new D(0), surplus = new D(0);
  let rentalProperties = 0;
  for (const property of properties) {
    const activeUnits = property.units.filter((unit) => unit.status !== "ARCHIVED");
    if (!activeUnits.length) { missing.add("vermietete_einheiten"); continue; }
    const selfUsed = (unit: PortfolioProperty["units"][number]) => unit.status === "UNRENTABLE" && /^selbst genutzt(?:[.!;\s]|$)/iu.test(unit.features.trim()) &&
      !unit.leases.some((lease) => lease.startsOn <= asOf && (!lease.endsOn || lease.endsOn >= asOf));
    if (activeUnits.every(selfUsed)) continue;
    if (activeUnits.some(selfUsed)) { missing.add("gemischte_eigennutzung"); continue; }
    rentalProperties++;

    const financing = property.bankFinancing;
    if (!financing || typeof financing !== "object" || Array.isArray(financing)) {
      missing.add("finanzierung");
    } else {
      const data = financing as Record<string, unknown>;
      const version = data.version;
      const balance = version === 1 ? legacyAmount(data.balance) : version === 2 ? decimalAmount(data.balance) : null;
      const payment = version === 1 ? legacyAmount(data.monthlyPayment) : version === 2 ? decimalAmount(data.monthlyPayment) : null;
      const ownerCosts = version === 2 ? decimalAmount(data.monthlyOwnerCosts) : null;
      if (version !== 1 && version !== 2) missing.add("finanzierungsversion");
      if (version === 2 && typeof data.rentIsNet !== "boolean") missing.add("mietpool_kennzeichnung");
      if (version === 1) missing.add("eigentuemerkosten");
      if (balance == null) missing.add("darlehensstand"); else debt = add(debt, balance);
      if (payment == null) missing.add("kreditrate");
      if (version === 2 && ownerCosts == null && data.rentIsNet !== true) missing.add("eigentuemerkosten");

      let rent = new D(0);
      let rentKnown = true;
      for (const unit of activeUnits) {
        const lease = unit.leases.find((item) => item.startsOn <= asOf && (!item.endsOn || item.endsOn >= asOf));
        const term = lease?.terms.filter((item) => item.effectiveFrom <= asOf).at(-1);
        if (lease) {
          if (!term) rentKnown = false; else rent = rent.plus(term.baseRent);
        } else if (unit.status !== "VACANT") rentKnown = false;
      }
      if (!rentKnown) missing.add("miete");
      if (rentKnown && payment != null && version === 2 && (ownerCosts != null || data.rentIsNet === true) && typeof data.rentIsNet === "boolean") {
        const netRent = data.rentIsNet === true ? rent : rent.minus(rent.times(rentLossRate).div(100));
        const costs = data.rentIsNet === true ? new D(0) : ownerCosts ?? new D(0);
        surplus = surplus.plus(netRent.minus(costs).minus(payment));
      }
    }
    const latestValue = property.valuations[0]?.amount;
    if (latestValue == null) missing.add("immobilienwert"); else value = add(value, latestValue);
  }
  if (!rentalProperties) missing.add("vermietete_immobilien");
  const isComplete = missing.size === 0;
  return {
    format: "portfolio-summary" as const,
    version: 1 as const,
    as_of: asOf.toISOString().slice(0, 10),
    complete: isComplete,
    missing: [...missing].sort(),
    monthly_surplus: isComplete ? moneyText(surplus) : null,
    total_debt: missing.has("vermietete_immobilien") || missing.has("darlehensstand") || missing.has("finanzierung") || missing.has("finanzierungsversion") ? null : moneyText(debt),
    total_value: missing.has("vermietete_immobilien") || missing.has("immobilienwert") ? null : moneyText(value),
  };
}

export async function currentPortfolioSummary() {
  const asOf = berlinToday();
  const properties = await getDb().property.findMany({
    where: { archivedAt: null },
    select: {
      bankFinancing: true,
      purchaseDate: true,
      units: { select: { status: true, features: true, leases: { select: {
        startsOn: true, endsOn: true, terms: { orderBy: { effectiveFrom: "asc" }, select: { effectiveFrom: true, baseRent: true } },
      } } } },
      valuations: { where: { on: { lte: asOf }, retired: null }, orderBy: [{ on: "desc" }, { createdAt: "desc" }], take: 1, select: { amount: true } },
    },
  });
  return buildPortfolioSummary(properties, asOf);
}
