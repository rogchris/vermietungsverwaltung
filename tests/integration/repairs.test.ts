import { afterAll, expect, it } from "vitest";
import { getDb } from "../../src/lib/db";
import { recordExpense } from "../../src/modules/finance/service";
import { expenseInput } from "../../src/modules/finance/validation";
import { saveRepair, unitRepairArchive } from "../../src/modules/rental-units/repairs";
import { repairInput } from "../../src/modules/rental-units/validation";
import { financeFixture } from "../support/finance-fixture";
import { masterDataFixture } from "../support/master-data-fixture";

const db = getDb();
afterAll(() => db.$disconnect());

it("bewahrt Reparaturen ohne Kosten und schützt Zuordnung und Korrekturen", async () => {
  const user = await masterDataFixture();
  try {
    const { unitId, propertyId } = await financeFixture(user.id, user.prefix);
    const foreign = await financeFixture(user.id, user.prefix + " separat");
    const id = crypto.randomUUID();
    await recordExpense(user.id, expenseInput.parse({ id, propertyId, unitId, paidOn: "2025-12-05", amount: "25",
      category: "MAINTENANCE", description: "Synthetische Instandhaltung", vendor: "" }));
    const repair = repairInput.parse({ completedOn: "2025-12-04", description: "Synthetische Reparatur", vendor: "", expenseId: "" });
    await expect(saveRepair(user.id, foreign.unitId, crypto.randomUUID(), { ...repair, expenseId: id })).rejects.toThrow("nicht zugeordnet");
    const repairId = crypto.randomUUID();
    await saveRepair(user.id, unitId, repairId, repair);
    expect((await unitRepairArchive(unitId)).repairs[0]).toMatchObject({ expenseId: null, version: 0 });
    await saveRepair(user.id, unitId, repairId, { ...repair, expenseId: id }, 0);
    await expect(saveRepair(user.id, unitId, repairId, repair, 0)).rejects.toThrow("inzwischen geändert");
    await expect(saveRepair(user.id, unitId, crypto.randomUUID(), { ...repair, expenseId: id })).rejects.toThrow("nicht zugeordnet");
    expect((await unitRepairArchive(unitId)).repairs[0]).toMatchObject({ expenseId: id, version: 1 });
    expect(await db.auditEvent.count({ where: { actorId: user.id, targetType: "Repair", targetId: repairId } })).toBe(2);
  } finally { await user.dispose(); }
});
