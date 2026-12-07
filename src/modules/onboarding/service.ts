import { getDb } from "@/lib/db";
import { onboardingSteps } from "./steps";

export async function onboardingProgress() {
  const db = getDb();
  const [properties, units, tenants, leases, receivables, firstProperty, vacantUnit] = await Promise.all([
    db.property.count({ where: { archivedAt: null } }),
    db.rentalUnit.count({ where: { status: { not: "ARCHIVED" }, property: { archivedAt: null } } }),
    db.tenant.count({ where: { archivedAt: null } }),
    db.lease.count(),
    db.rentReceivable.count(),
    db.property.findFirst({ where: { archivedAt: null }, orderBy: { createdAt: "asc" }, select: { id: true } }),
    db.rentalUnit.findFirst({ where: { status: "VACANT", property: { archivedAt: null } }, orderBy: { createdAt: "asc" }, select: { id: true } }),
  ]);
  return onboardingSteps({ properties, units, tenants, leases, receivables, firstPropertyId: firstProperty?.id ?? null, vacantUnitId: vacantUnit?.id ?? null });
}
