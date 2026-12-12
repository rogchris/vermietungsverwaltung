import { getDb } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { balance, sumAmounts } from "@/modules/finance/calculation";
import { berlinToday } from "@/modules/stammdaten/calendar";
import type { DraftInput } from "./calculation";

type Client = Prisma.TransactionClient;
const zero = new Prisma.Decimal(0);
const bounds = (year: number) => ({ gte: new Date(Date.UTC(year, 0, 1)), lt: new Date(Date.UTC(year + 1, 0, 1)) });

// Liest alle Grundlagen einer Abrechnung. Ohne übergebenen Client in einer eigenen konsistenten Transaktion.
export async function loadDraftInput(propertyId: string, year: number, client?: Client): Promise<DraftInput> {
  if (!client) return getDb().$transaction((tx) => loadDraftInput(propertyId, year, tx), { isolationLevel: "RepeatableRead" });
  const range = bounds(year);
  const overlapsYear = { startsOn: { lt: range.lt }, OR: [{ endsOn: null }, { endsOn: { gte: range.gte } }] };
  const [units, leases, expenses, keys, heating, receivables] = await Promise.all([
    client.rentalUnit.findMany({ where: { propertyId, OR: [{ status: { not: "ARCHIVED" } }, { leases: { some: overlapsYear } }] },
      select: { id: true, label: true, livingArea: true }, orderBy: { label: "asc" } }),
    client.lease.findMany({ where: { unit: { propertyId }, ...overlapsYear }, include: {
      terms: { select: { effectiveFrom: true, operatingMode: true, heatingMode: true } },
      occupancy: { select: { effectiveFrom: true, persons: true } },
      tenants: { select: { tenant: { select: { firstName: true, lastName: true } } }, orderBy: { tenant: { lastName: "asc" } } },
    }, orderBy: { startsOn: "asc" } }),
    client.expense.findMany({ where: { propertyId, category: "OPERATING", voidedOn: null, paidOn: range },
      select: { id: true, amount: true, operatingCostType: true, operatingCostNote: true, unitId: true }, orderBy: [{ paidOn: "asc" }, { id: "asc" }] }),
    client.costAllocationKey.findMany({ where: { propertyId }, select: { costType: true, key: true } }),
    client.heatingCharge.findMany({ where: { year, lease: { unit: { propertyId } } }, select: { leaseId: true, amount: true } }),
    client.rentReceivable.findMany({ where: { kind: "RENT", voidedOn: null, period: range, lease: { unit: { propertyId } } },
      select: { leaseId: true, operating: true, heating: true } }),
  ]);
  const advances: DraftInput["advances"] = {};
  for (const row of receivables) {
    const entry = advances[row.leaseId] ??= { operating: zero, heating: zero };
    entry.operating = entry.operating.plus(row.operating);
    entry.heating = entry.heating.plus(row.heating);
  }
  return {
    year, units, advances,
    leases: leases.map((lease) => ({ id: lease.id, unitId: lease.unitId, startsOn: lease.startsOn, endsOn: lease.endsOn, terms: lease.terms, occupancy: lease.occupancy,
      parties: lease.tenants.map(({ tenant }) => `${tenant.firstName} ${tenant.lastName}`) })),
    expenses: expenses.map((row) => ({ id: row.id, amount: row.amount, costType: row.operatingCostType, note: row.operatingCostNote, unitId: row.unitId })),
    keys: Object.fromEntries(keys.map((row) => [row.costType, row.key])),
    heating: Object.fromEntries(heating.map((row) => [row.leaseId, row.amount])),
  };
}

// Offene Vorauszahlungsforderungen des Jahres je Mietverhältnis zum heutigen Tag, als Hinweis zur Abrechnung.
export async function openAdvances(propertyId: string, year: number) {
  const rows = await getDb().rentReceivable.findMany({
    where: { kind: "RENT", voidedOn: null, period: bounds(year), lease: { unit: { propertyId } } },
    include: { allocations: { where: { voidedOn: null }, select: { amount: true } } },
  });
  const today = berlinToday();
  const open: Record<string, Prisma.Decimal> = {};
  for (const row of rows) {
    if (row.dueOn > today) continue;
    const amount = balance(row, sumAmounts(row.allocations));
    if (amount.gt(0)) open[row.leaseId] = (open[row.leaseId] ?? zero).plus(amount);
  }
  return open;
}

export function settlementProperties() {
  return getDb().property.findMany({ where: { archivedAt: null }, select: { id: true, name: true }, orderBy: { name: "asc" } });
}

export function settlementHistory(propertyId: string, year: number) {
  return getDb().settlement.findMany({ where: { propertyId, year }, orderBy: { version: "desc" }, include: {
    statements: { orderBy: { id: "asc" }, include: { lease: { select: { unit: { select: { label: true } } } } } },
  } });
}
