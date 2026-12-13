import type { z } from "zod";
import { getDb } from "@/lib/db";
import { berlinToday } from "../stammdaten/calendar";
import { audit, ensureVersion, MasterDataError, writeMasterData } from "../stammdaten/mutations";
import type { repairInput } from "./validation";

export function unitRepairArchive(unitId: string) {
  return getDb().rentalUnit.findUniqueOrThrow({
    where: { id: unitId },
    select: {
      repairs: { orderBy: [{ completedOn: "desc" }, { id: "desc" }] },
      expenses: {
        where: { category: "MAINTENANCE", OR: [{ voidedOn: null }, { repair: { isNot: null } }] },
        orderBy: [{ paidOn: "desc" }, { id: "desc" }],
        include: { documents: { select: { id: true, filename: true }, orderBy: { createdAt: "desc" } } },
      },
    },
  });
}

export function saveRepair(actor: string, unitId: string, id: string, data: z.output<typeof repairInput>, version?: number) {
  if (data.completedOn > berlinToday()) throw new MasterDataError("Das Reparaturdatum liegt in der Zukunft.");
  return writeMasterData(async (tx) => {
    const unit = await tx.rentalUnit.findFirst({
      where: { id: unitId, status: { not: "ARCHIVED" }, property: { archivedAt: null } }, select: { propertyId: true },
    });
    if (!unit) throw new MasterDataError("Die Einheit ist nicht mehr bearbeitbar.");

    if (data.expenseId) {
      const expense = await tx.expense.findFirst({
        where: { id: data.expenseId, unitId, propertyId: unit.propertyId, category: "MAINTENANCE" },
        select: { voidedOn: true, repair: { select: { id: true } } },
      });
      if (!expense || ((expense.voidedOn || expense.repair) && expense.repair?.id !== id)) {
        throw new MasterDataError("Diese Ausgabe kann der Reparatur nicht zugeordnet werden.");
      }
    }

    if (version === undefined) {
      await tx.repair.create({ data: { id, unitId, ...data } });
    } else {
      ensureVersion(await tx.repair.updateMany({
        where: { id, unitId, version }, data: { ...data, version: { increment: 1 } },
      }));
    }
    await audit(tx, actor, version === undefined ? "repair.created" : "repair.updated", "Repair", id);
  });
}
