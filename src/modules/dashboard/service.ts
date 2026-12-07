import { getDb } from "@/lib/db";
import { activeLeaseOn, berlinDate } from "@/modules/stammdaten/calendar";
import { financeReport } from "@/modules/finance/report";

export async function dashboardData(start: Date, months: number, propertyId: string | null) {
  const report = await financeReport(start, months, propertyId);
  const properties = await getDb().property.findMany({
    where: { id: propertyId ?? undefined },
    include: { units: { where: { status: { not: "ARCHIVED" } }, orderBy: { label: "asc" }, select: {
      id: true, label: true, status: true, leases: { where: activeLeaseOn(report.asOf), select: { id: true }, take: 1 },
    } } }, orderBy: { name: "asc" },
  });
  const current = properties.filter(({ archivedAt }) => !archivedAt || berlinDate(archivedAt) > report.asOf);
  const isVacant = (unit: (typeof current)[number]["units"][number]) => !unit.leases.length && unit.status === "VACANT";
  const inventory = current.map(({ id, name, city, units }) => ({
    id, name, city, units: units.length,
    rented: units.filter((unit) => unit.leases.length || unit.status === "RENTED").length,
    vacant: units.filter(isVacant).length,
  }));
  const totals = inventory.reduce((total, row) => ({ units: total.units + row.units, rented: total.rented + row.rented, vacant: total.vacant + row.vacant }), { units: 0, rented: 0, vacant: 0 });
  const maximum = report.received.abs().gt(report.spent.abs()) ? report.received.abs() : report.spent.abs();
  const bar = (value: typeof report.received) => maximum.isZero() ? "0%" : value.abs().div(maximum).times(100).toFixed(2) + "%";
  // Offene Punkte für "Was ist zu tun?": älteste Rückstände zuerst, danach leerstehende Einheiten.
  const arrears = [...report.arrears].sort((a, b) => +a.dueOn - +b.dueOn || a.lease.unit.property.name.localeCompare(b.lease.unit.property.name, "de"));
  const vacantUnits = current.flatMap((property) => property.units.filter(isVacant)
    .map((unit) => ({ id: unit.id, label: unit.label, propertyName: property.name })));
  return { report, inventory, totals, arrears, vacantUnits, comparison: { received: bar(report.received), spent: bar(report.spent) } };
}
