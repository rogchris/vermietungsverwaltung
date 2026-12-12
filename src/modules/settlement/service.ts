import type { z } from "zod";
import { audit, MasterDataError, writeMasterData } from "@/modules/stammdaten/mutations";
import type { occupancyInput, settingKeyInput } from "./validation";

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
