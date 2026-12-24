import { getDb } from "@/lib/db";
import { Prisma } from "@/generated/prisma/client";
import { balance, sumAmounts } from "@/modules/finance/calculation";
import { berlinToday } from "@/modules/stammdaten/calendar";
import { compareAnnualCosts } from "./review";
import { advanceShare, type DraftInput } from "./calculation";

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
      terms: { select: { effectiveFrom: true, operatingMode: true, heatingMode: true, operatingCosts: true, heatingCosts: true } },
      occupancy: { select: { effectiveFrom: true, persons: true } },
      tenants: { select: { tenant: { select: { firstName: true, lastName: true } } }, orderBy: { tenant: { lastName: "asc" } } },
    }, orderBy: { startsOn: "asc" } }),
    client.expense.findMany({ where: { propertyId, category: "OPERATING", voidedOn: null, paidOn: range },
      select: { id: true, amount: true, operatingCostType: true, operatingCostNote: true, unitId: true }, orderBy: [{ paidOn: "asc" }, { id: "asc" }] }),
    client.costAllocationKey.findMany({ where: { propertyId }, select: { costType: true, key: true } }),
    client.heatingCharge.findMany({ where: { year, lease: { unit: { propertyId } } }, select: { leaseId: true, amount: true } }),
    client.rentReceivable.findMany({ where: { kind: "RENT", voidedOn: null, period: range, lease: { unit: { propertyId } } },
      select: { leaseId: true, period: true, operating: true, heating: true } }),
  ]);
  const missingCharges = leases.filter((lease) => lease.terms.some((term) => term.operatingCosts === null || term.heatingCosts === null))
    .map((lease) => ({ leaseId: lease.id, unitId: lease.unitId }));
  const blocked = new Set(missingCharges.map((row) => row.leaseId));
  const advances: DraftInput["advances"] = Object.fromEntries(leases.map((lease) =>
    [lease.id, blocked.has(lease.id) ? { operating: zero, heating: zero } : advanceShare(lease, receivables.filter((row) => row.leaseId === lease.id))]));
  return {
    year, units, advances, missingCharges,
    leases: leases.map((lease) => ({ id: lease.id, unitId: lease.unitId, startsOn: lease.startsOn, endsOn: lease.endsOn, occupancy: lease.occupancy,
      terms: lease.terms.map(({ effectiveFrom, operatingMode, heatingMode }) => ({ effectiveFrom, operatingMode, heatingMode })),
      parties: lease.tenants.map(({ tenant }) => `${tenant.firstName} ${tenant.lastName}`) })),
    expenses: expenses.map((row) => ({ id: row.id, amount: row.amount, costType: row.operatingCostType, note: row.operatingCostNote, unitId: row.unitId })),
    keys: Object.fromEntries(keys.map((row) => [row.costType, row.key])),
    heating: Object.fromEntries(heating.map((row) => [row.leaseId, row.amount])),
  };
}

export function loadSettlementReview(propertyId: string, year: number) {
  return getDb().$transaction(async (tx) => {
    const expenses = { propertyId, category: "OPERATING", voidedOn: null } as const;
    const [input, prior, missingDocuments] = await Promise.all([
      loadDraftInput(propertyId, year, tx),
      tx.expense.groupBy({
        by: ["operatingCostType"], where: { ...expenses, paidOn: bounds(year - 1) }, _sum: { amount: true },
      }),
      tx.expense.findMany({
        where: { ...expenses, paidOn: bounds(year), documents: { none: {} } },
        select: { id: true, description: true, paidOn: true, amount: true },
        orderBy: [{ paidOn: "asc" }, { id: "asc" }],
      }),
    ]);
    const priorTotals = new Map(prior.map((row) => [row.operatingCostType, row._sum.amount ?? zero]));
    return { input, costs: compareAnnualCosts(input.expenses, priorTotals), hasPrior: prior.length > 0, missingDocuments };
  }, { isolationLevel: "RepeatableRead" });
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

// Archivierte Immobilien bleiben wählbar, damit Schlussabrechnungen und frühere Fassungen erreichbar sind.
export async function settlementProperties() {
  const rows = await getDb().property.findMany({ select: { id: true, name: true, archivedAt: true }, orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { name: "asc" }] });
  return rows.map((row) => ({ id: row.id, name: row.name, archived: !!row.archivedAt }));
}

export function settlementHistory(propertyId: string, year: number) {
  return getDb().settlement.findMany({ where: { propertyId, year }, orderBy: { version: "desc" }, include: {
    statements: { orderBy: { id: "asc" }, include: { lease: { select: { unit: { select: { label: true } } } } } },
  } });
}
