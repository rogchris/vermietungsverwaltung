import type { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { audit, MasterDataError, writeMasterData } from "@/modules/stammdaten/mutations";
import { berlinToday } from "@/modules/stammdaten/calendar";
import { settlementDraft } from "./calculation";
import { loadDraftInput } from "./loader";
import type { heatingInput, occupancyInput, settingKeyInput } from "./validation";

const error = (message: string) => new MasterDataError(message);

// Verteilerschlüssel gelten je Objekt und Kostenart. Heizkosten kommen aus der Messdienst-Abrechnung und haben keinen Schlüssel.
export async function setAllocationKey(actor: string, data: z.output<typeof settingKeyInput>) {
  if (data.costType === "HEATING") throw error("Heizkosten werden aus der Messdienst-Abrechnung übernommen.");
  return writeMasterData(async (tx) => {
    if (!await tx.property.findUnique({ where: { id: data.propertyId }, select: { id: true } })) throw error("Die Immobilie ist nicht verfügbar.");
    await tx.costAllocationKey.upsert({
      where: { propertyId_costType: { propertyId: data.propertyId, costType: data.costType } },
      create: data, update: { key: data.key },
    });
    await audit(tx, actor, "allocation_key.set", "Property", data.propertyId);
  });
}

// Die Personenzahl wird mit Gültigkeitsdatum gespeichert, damit ein Wechsel im Jahr tagesgenau zählt.
export function setOccupancy(actor: string, data: z.output<typeof occupancyInput>) {
  return writeMasterData(async (tx) => {
    const lease = await tx.lease.findUnique({ where: { id: data.leaseId }, select: { startsOn: true } });
    if (!lease) throw error("Der Mietvertrag ist nicht verfügbar.");
    if (data.effectiveFrom < lease.startsOn) throw error("Die Personenzahl kann nicht vor Vertragsbeginn gelten.");
    await tx.leaseOccupancy.upsert({
      where: { leaseId_effectiveFrom: { leaseId: data.leaseId, effectiveFrom: data.effectiveFrom } },
      create: data, update: { persons: data.persons },
    });
    await audit(tx, actor, "occupancy.set", "Lease", data.leaseId);
  });
}

// Heizkosten je Mietverhältnis laut Messdienst. Nach dem Festschreiben bleibt der Betrag des Jahres unverändert.
export async function setHeatingCharge(actor: string, data: z.output<typeof heatingInput>) {
  return writeMasterData(async (tx) => {
    const lease = await tx.lease.findUnique({ where: { id: data.leaseId }, select: { unit: { select: { propertyId: true } } } });
    if (!lease) throw error("Der Mietvertrag ist nicht verfügbar.");
    if (await tx.settlement.count({ where: { propertyId: lease.unit.propertyId, year: data.year, voidedOn: null } })) {
      throw error("Für dieses Jahr ist bereits eine Abrechnung festgeschrieben.");
    }
    const values = { amount: data.amount, documentId: data.documentId ?? null };
    await tx.heatingCharge.upsert({ where: { leaseId_year: { leaseId: data.leaseId, year: data.year } }, create: { leaseId: data.leaseId, year: data.year, ...values }, update: values });
    await audit(tx, actor, "heating_charge.set", "Lease", data.leaseId);
  });
}

const DAY = 86_400_000;
const duplicate = "Für dieses Jahr wurde bereits eine Abrechnung festgeschrieben.";

// Speichert den Entwurf unveränderlich und bucht das Ergebnis: Nachzahlung als Forderung, Guthaben als Gutschrift ohne Zahlungseingang.
export async function finalizeSettlement(actor: string, propertyId: string, year: number) {
  const today = berlinToday();
  if (year >= today.getUTCFullYear()) throw error("Das Abrechnungsjahr ist noch nicht abgeschlossen.");
  try {
    return await writeMasterData(async (tx) => {
      if (await tx.settlement.count({ where: { propertyId, year, voidedOn: null } })) throw error(duplicate);
      const draft = settlementDraft(await loadDraftInput(propertyId, year, tx));
      if (draft.blockers.length) throw error("Die Abrechnung hat noch offene Punkte.");
      if (!draft.statements.length) throw error("Ohne Mietverhältnis mit Vorauszahlungen gibt es nichts abzurechnen.");
      const last = await tx.settlement.aggregate({ where: { propertyId, year }, _max: { version: true } });
      const settlement = await tx.settlement.create({ data: { propertyId, year, version: (last._max.version ?? 0) + 1, settledOn: today } });
      await audit(tx, actor, "settlement.finalized", "Settlement", settlement.id);
      // Die Nachzahlung gehört zum Dezember des Abrechnungsjahres. So kollidieren mehrere Jahre nicht im selben Buchungsmonat.
      const period = new Date(Date.UTC(year, 11, 1));
      for (const statement of draft.statements) {
        const saved = await tx.settlementStatement.create({ data: {
          settlementId: settlement.id, leaseId: statement.leaseId, days: statement.days,
          totalCosts: statement.totalCosts, advances: statement.advances, result: statement.result,
          lines: { create: statement.lines.map((line, position) => ({ position, costType: line.costType, label: line.label, key: line.key,
            totalAmount: line.totalAmount, basis: line.basis, share: line.share, amount: line.amount })) },
        } });
        if (statement.result.gt(0)) {
          const previous = await tx.rentReceivable.aggregate({ where: { leaseId: statement.leaseId, period, kind: "SETTLEMENT" }, _max: { revision: true } });
          const receivable = await tx.rentReceivable.create({ data: {
            leaseId: statement.leaseId, period, kind: "SETTLEMENT", revision: previous._max.revision === null ? 0 : previous._max.revision + 1,
            dueOn: new Date(+today + 30 * DAY), bookedOn: today, baseRent: 0, operating: 0, heating: 0,
            settlementAmount: statement.result, settlementStatementId: saved.id,
          } });
          await audit(tx, actor, "receivable.settlement_created", "RentReceivable", receivable.id);
        } else if (statement.result.lt(0)) {
          const payment = await tx.payment.create({ data: {
            id: crypto.randomUUID(), propertyId, receivedOn: today, amount: statement.result.negated(), origin: "SETTLEMENT_CREDIT",
            note: `Guthaben Nebenkostenabrechnung ${year}`, settlementStatementId: saved.id,
          } });
          await audit(tx, actor, "payment.settlement_credit_created", "Payment", payment.id);
        }
      }
      return settlement.id;
    });
  } catch (cause) {
    if (cause instanceof Prisma.PrismaClientKnownRequestError && cause.code === "P2002" && JSON.stringify(cause.meta ?? {}).includes("Settlement")) throw error(duplicate);
    throw cause;
  }
}

// Storniert eine Abrechnung samt Nachzahlungen und Gutschriften. Verrechnete oder ausgezahlte Beträge müssen vorher gelöst werden.
export function voidSettlement(actor: string, data: { id: string; reason: string }) {
  return writeMasterData(async (tx) => {
    const settlement = await tx.settlement.findUnique({ where: { id: data.id }, include: { statements: { select: { id: true } } } });
    if (!settlement) throw error("Die Abrechnung ist nicht verfügbar.");
    if (settlement.voidedOn) throw error("Die Abrechnung wurde bereits storniert.");
    const statementIds = settlement.statements.map((row) => row.id);
    const linked = { settlementStatementId: { in: statementIds }, voidedOn: null };
    const blocked = await tx.allocation.count({ where: { voidedOn: null, OR: [{ receivable: linked }, { payment: linked }] } })
      + await tx.payment.count({ where: { ...linked, paidOutOn: { not: null } } });
    if (blocked) throw error("Löse zuerst die Zuordnungen der Nachzahlung oder des Guthabens.");
    const voided = { voidedOn: berlinToday(), voidReason: data.reason };
    const receivables = await tx.rentReceivable.findMany({ where: linked, select: { id: true } });
    const payments = await tx.payment.findMany({ where: linked, select: { id: true } });
    await tx.rentReceivable.updateMany({ where: linked, data: voided });
    await tx.payment.updateMany({ where: linked, data: voided });
    await tx.settlement.update({ where: { id: settlement.id }, data: voided });
    await audit(tx, actor, "settlement.voided", "Settlement", settlement.id);
    for (const row of receivables) await audit(tx, actor, "receivable.reversed", "RentReceivable", row.id);
    for (const row of payments) await audit(tx, actor, "payment.reversed", "Payment", row.id);
  });
}
