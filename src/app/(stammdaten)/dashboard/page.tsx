import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { requireAccess } from "@/modules/authentication/access";
import { getDb } from "@/lib/db";
import { financeSelection } from "@/modules/finance/presentation";
import { dashboardData } from "@/modules/dashboard/service";
import { displayDate } from "@/modules/stammdaten/presentation";
import { PageTitle, RecordList, Section } from "@/components/stammdaten/views";
import { FinanceTotals, PeriodFilter, euro } from "@/components/finance/overview";
import { KpiTiles } from "@/components/dashboard/kpi";
import { OnboardingChecklist } from "@/components/dashboard/onboarding";
import { onboardingProgress } from "@/modules/onboarding/service";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Search } from "../routing";

const shown = 5;

export default async function DashboardPage({ searchParams }: { searchParams: Search }) {
  const [session, params] = await Promise.all([requireAccess(), searchParams]);
  const selection = financeSelection(params);
  const [data, steps, properties] = await Promise.all([
    dashboardData(selection.start, selection.months, selection.propertyId), onboardingProgress(),
    getDb().property.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const { report, totals, arrears, vacantUnits } = data;
  const asOf = displayDate(report.asOf);
  const tasks = arrears.length + vacantUnits.length;

  return <>
    <PageTitle title="Dashboard" description="Bestand und Finanzlage im gewählten Zeitraum." />
    {steps.some((step) => !step.done) && <OnboardingChecklist steps={steps} canEdit={session.user.role === "ADMIN"} />}
    <PeriodFilter href="/dashboard" selection={selection} properties={properties} />
    <KpiTiles items={[
      { label: "Vermietet", value: `${totals.rented} von ${totals.units}`, tone: "neutral",
        hint: `Einheiten in ${data.inventory.length} ${data.inventory.length === 1 ? "Immobilie" : "Immobilien"}` },
      { label: "Leerstand", value: totals.vacant, tone: totals.vacant ? "warning" : "success",
        hint: totals.vacant === 1 ? "Einheit leerstehend" : "Einheiten leerstehend" },
      { label: "Cashflow", value: euro(report.cashflow), tone: report.cashflow.isNegative() ? "danger" : "neutral",
        hint: "Eingänge abzüglich Ausgaben im Zeitraum" },
      { label: "Rückstände", value: euro(report.overdue), tone: report.overdue.gt(0) ? "danger" : "success",
        hint: `zum ${asOf} · offen gesamt ${euro(report.open)}` },
    ]} />
    <Section title="Was ist zu tun?">
      {!tasks && <p className="text-sm text-muted-foreground">Keine Rückstände und kein Leerstand zum {asOf}.</p>}
      {arrears.length > 0 && <div className="grid gap-2">
        <h3 className="text-sm font-medium">Überfällige Mieten ({arrears.length})</h3>
        <ul className="divide-y divide-border rounded-lg border border-border">
          {arrears.slice(0, shown).map((row) => <li key={row.id}>
            <Link href={`/mietvertraege/${row.leaseId}`} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-background">
              <div className="grid min-w-0 flex-1 gap-1">
                <span className="break-words font-medium">{row.lease.unit.property.name} · {row.lease.unit.label}</span>
                <span className="text-sm text-muted-foreground">Miete {row.period.toISOString().slice(0, 7)} · fällig seit {displayDate(row.dueOn)}</span>
              </div>
              <StatusBadge tone="danger"><span className="tabular-nums">{euro(row.open)}</span></StatusBadge>
              <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
          </li>)}
        </ul>
        <Link href={"/finanzen" + selection.query} className="w-fit text-sm text-primary underline">
          {arrears.length > shown ? `Alle ${arrears.length} Rückstände in Finanzen anzeigen` : "Zu den Finanzen"}
        </Link>
      </div>}
      {vacantUnits.length > 0 && <div className="grid gap-2">
        <h3 className="text-sm font-medium">Leerstehende Einheiten ({vacantUnits.length})</h3>
        <RecordList empty="" records={vacantUnits.slice(0, shown).map((unit) => ({
          href: `/einheiten/${unit.id}`, title: `${unit.propertyName} · ${unit.label}`, status: "Leerstehend",
        }))} />
        {vacantUnits.length > shown && <Link href="/immobilien" className="w-fit text-sm text-primary underline">Alle Immobilien anzeigen</Link>}
      </div>}
    </Section>
    <FinanceTotals report={report} />
    <Section title="Einnahmen und Ausgaben">
      {[{ label: "Eingänge", value: report.received, width: data.comparison.received }, { label: "Ausgaben", value: report.spent, width: data.comparison.spent }].map((row) =>
        <div key={row.label} className="grid gap-1 text-sm"><span>{row.label} · <span className="tabular-nums">{euro(row.value)}</span></span>
          <div aria-hidden="true" className="h-2 rounded bg-border"><div className="h-2 rounded bg-primary" style={{ width: row.width }} /></div>
        </div>)}
    </Section>
    <Section title="Objektübersicht"><RecordList records={data.inventory.map((item) => ({ href: `/immobilien/${item.id}`, title: item.name,
      subtitle: item.city + " · " + item.units + " Einheiten", status: item.rented + " vermietet" }))} empty="Für die Auswahl sind keine Immobilien vorhanden." /></Section>
  </>;
}
