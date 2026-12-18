import { createHash, randomUUID } from "node:crypto";
import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { addRentConditionInTransaction, createLeaseInTransaction } from "@/modules/leases/service";
import { conditionInput, leaseInput } from "@/modules/leases/validation";
import { market } from "@/modules/valuation/market";
import { applyRevision, change } from "@/modules/valuation/write";
import { createPlaceholderTenantInTransaction } from "@/modules/tenants/service";
import { audit, MasterDataError, writeMasterData } from "@/modules/stammdaten/mutations";
import { saveBankFinancingInTransaction } from "@/modules/properties/service";
import { type PortfolioImportFile } from "./portfolio-import-schema";

const failure = (message: string) => new MasterDataError(message);

function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, canonical(item)]));
  }
  return value;
}

export function portfolioImportHash(value: PortfolioImportFile) {
  return createHash("sha256").update(JSON.stringify(canonical(value))).digest("hex");
}

type ResolvedPlan = {
  alreadyImported: boolean;
  payloadHash: string;
  properties: Map<string, { id: string; name: string; version: number; purchaseDate: Date | null }>;
  units: Map<string, { id: string; label: string; propertyId: string }>;
  summary: {
    importId: string;
    properties: { id: string; name: string; financingVersion: 2; valuations: { on: string; amount: string; source: string }[] }[];
    leases: { propertyName: string; unitLabel: string; tenantName: string; startsOn: string; startApproximate: boolean; receivablesFrom: string; terms: { effectiveFrom: string; baseRent: string }[] }[];
    counts: { properties: number; tenants: number; leases: number; rentConditions: number; valuations: number };
  };
};

async function resolvePlan(tx: Prisma.TransactionClient, value: PortfolioImportFile, actorId?: string): Promise<ResolvedPlan> {
  const payloadHash = portfolioImportHash(value);
  const existing = await tx.portfolioImport.findUnique({ where: { importId: value.importId } });
  if (existing) {
    if (existing.payloadHash !== payloadHash) throw failure("Diese Import-ID wurde bereits mit anderen Daten verwendet.");
    return {
      alreadyImported: true,
      payloadHash,
      properties: new Map(),
      units: new Map(),
      summary: { importId: value.importId, properties: [], leases: [], counts: {
        properties: existing.propertyCount, tenants: existing.leaseCount, leases: existing.leaseCount,
        rentConditions: 0, valuations: existing.valuationCount,
      } },
    };
  }

  if (actorId && !await tx.user.findUnique({ where: { id: actorId }, select: { id: true } })) {
    throw failure("Das Audit-Konto wurde nicht gefunden.");
  }
  const properties = await tx.property.findMany({
    where: { id: { in: value.properties.map((item) => item.id) }, archivedAt: null },
    select: { id: true, name: true, version: true, purchaseDate: true },
  });
  if (properties.length !== value.properties.length) throw failure("Mindestens ein Objekt fehlt oder ist archiviert.");
  const propertiesById = new Map(properties.map((item) => [item.id, item]));

  const targets = value.leases.map((item) => ({ propertyId: item.propertyId, label: item.unitLabel }));
  const units = targets.length ? await tx.rentalUnit.findMany({
    where: { OR: targets.map(({ propertyId, label }) => ({ propertyId, label })), status: { not: "ARCHIVED" }, property: { archivedAt: null } },
    select: { id: true, label: true, propertyId: true, leases: { select: { id: true }, take: 1 } },
  }) : [];
  if (units.length !== targets.length) throw failure("Mindestens eine Einheit wurde über Objekt-ID und Bezeichnung nicht gefunden.");
  if (units.some((unit) => unit.leases.length)) throw failure("Für mindestens eine Einheit besteht bereits ein Mietvertrag; der Import wurde abgebrochen.");
  const unitsByKey = new Map(units.map((unit) => [unit.propertyId + "\u0000" + unit.label, unit]));

  for (const item of value.properties) {
    const property = propertiesById.get(item.id)!;
    for (const valuation of item.valuations) {
      if (property.purchaseDate && new Date(valuation.on + "T00:00:00.000Z") < property.purchaseDate) {
        throw failure("Ein Bewertungsstichtag liegt vor dem Erwerbsdatum.");
      }
    }
  }

  const planProperties = value.properties.map((item) => ({
    id: item.id,
    name: propertiesById.get(item.id)!.name,
    financingVersion: 2 as const,
    valuations: item.valuations.map(({ on, amount, source }) => ({ on, amount, source })),
  }));
  const planLeases = value.leases.map((item) => {
    const property = propertiesById.get(item.propertyId)!;
    const unit = unitsByKey.get(item.propertyId + "\u0000" + item.unitLabel)!;
    const tenantName = "Mieter " + property.name + " " + unit.label;
    if (tenantName.length > 100) throw failure("Der Platzhaltername überschreitet die zulässige Länge.");
    return {
      propertyName: property.name,
      unitLabel: unit.label,
      tenantName,
      startsOn: item.lease.startsOn,
      startApproximate: item.lease.startApproximate,
      receivablesFrom: item.lease.receivablesFrom,
      terms: item.lease.terms.map(({ effectiveFrom, baseRent }) => ({ effectiveFrom, baseRent })),
    };
  });
  const valuations = value.properties.reduce((sum, item) => sum + item.valuations.length, 0);
  const rentConditions = value.leases.reduce((sum, item) => sum + item.lease.terms.length - 1, 0);
  return {
    alreadyImported: false,
    payloadHash,
    properties: propertiesById,
    units: new Map(units.map((unit) => [unit.propertyId + "\u0000" + unit.label, unit])),
    summary: {
      importId: value.importId,
      properties: planProperties,
      leases: planLeases,
      counts: { properties: value.properties.length, tenants: value.leases.length, leases: value.leases.length, rentConditions, valuations },
    },
  };
}

export async function planPortfolioImport(value: PortfolioImportFile) {
  return getDb().$transaction((tx) => resolvePlan(tx, value), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
}

export async function importPortfolio(actorId: string, value: PortfolioImportFile) {
  return writeMasterData(async (tx) => {
    const plan = await resolvePlan(tx, value, actorId);
    if (plan.alreadyImported) return { status: "already-imported" as const, counts: plan.summary.counts };

    await tx.portfolioImport.create({ data: {
      importId: value.importId,
      payloadHash: plan.payloadHash,
      actorId,
      propertyCount: value.properties.length,
      leaseCount: value.leases.length,
      valuationCount: plan.summary.counts.valuations,
    } });

    const marketData = await market(false, undefined, tx);
    for (const item of value.properties) {
      const property = plan.properties.get(item.id)!;
      await saveBankFinancingInTransaction(tx, actorId, property.id, property.version, item.bankFinancing);
      for (const valuation of item.valuations) {
        const input = change.parse({ kind: "manual", on: valuation.on, amount: valuation.amount, source: valuation.source });
        await applyRevision(tx, actorId, property.id, input, marketData.all, marketData.warning);
      }
    }

    for (const item of value.leases) {
      const unit = plan.units.get(item.propertyId + "\u0000" + item.unitLabel)!;
      const tenantId = randomUUID();
      const leaseId = randomUUID();
      const placeholderName = "Mieter " + plan.properties.get(item.propertyId)!.name + " " + unit.label;
      await createPlaceholderTenantInTransaction(tx, actorId, tenantId, placeholderName.slice("Mieter ".length));
      const firstTerm = item.lease.terms[0];
      const leaseData = leaseInput.parse({
        startsOn: item.lease.startsOn,
        endsOn: item.lease.endsOn ?? "",
        rentModel: item.lease.rentModel,
        dueDay: String(item.lease.dueDay),
        deposit: item.lease.deposit,
        depositTerms: item.lease.depositTerms,
        tenantIds: [tenantId],
        ...firstTerm,
      });
      await createLeaseInTransaction(tx, actorId, unit.id, leaseId, leaseData, new Date(item.lease.receivablesFrom + "T00:00:00.000Z"), item.lease.startApproximate);
      for (const [index, condition] of item.lease.terms.slice(1).entries()) {
        await addRentConditionInTransaction(
          tx, actorId, leaseId, index,
          conditionInput.parse({ ...condition, effectiveFrom: condition.effectiveFrom }),
        );
      }
    }

    await audit(tx, actorId, "portfolio.imported", "PortfolioImport", value.importId);
    return { status: "imported" as const, counts: plan.summary.counts };
  });
}
