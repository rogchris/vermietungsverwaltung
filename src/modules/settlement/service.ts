import type { z } from "zod";
import { audit, MasterDataError, writeMasterData } from "@/modules/stammdaten/mutations";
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
