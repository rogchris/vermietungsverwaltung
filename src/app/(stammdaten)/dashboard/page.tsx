import { Valuation } from "@/components/valuation";
import Link from "next/link";
import { ChevronRight, CircleAlert, House } from "lucide-react";
import { requireAccess } from "@/modules/authentication/access";
import { getDb } from "@/lib/db";
import { financeSelection } from "@/modules/finance/presentation";
import { dashboardData } from "@/modules/dashboard/service";
import { displayDate, displayPeriod } from "@/modules/stammdaten/presentation";
import { RecordList, Section } from "@/components/stammdaten/views";
import { PeriodFilter, euro } from "@/components/finance/overview";
import { KpiTiles } from "@/components/dashboard/kpi";
import { OnboardingChecklist } from "@/components/dashboard/onboarding";
import { onboardingProgress } from "@/modules/onboarding/service";
import { StatusBadge } from "@/components/ui/status-badge";
import type { Search } from "../routing";

const shown = 5;

// Ein Satz statt einer Zahlenwand: Er nennt, wie viele Themen offen sind. Die Details stehen in den Karten darunter.
function headline(units: number, topics: number) {
  if (!units) return "Richte zuerst deinen Bestand ein.";
  if (!topics) return "Alles im Plan. Es ist nichts offen.";
  return `${topics} ${topics === 1 ? "Thema braucht" : "Themen brauchen"} deine Aufmerksamkeit.`;
}

export default async function DashboardPage({ searchParams }: { searchParams: Search }) {
  const [session, params] = await Promise.all([requireAccess(), searchParams]);
  const selection = financeSelection(params);
  const [data, steps, properties, incompleteLeases] = await Promise.all([
    dashboardData(selection.start, selection.months, selection.propertyId), onboardingProgress(),
    getDb().property.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getDb().lease.findMany({
      where: { unit: { property: { archivedAt: null } }, OR: [
        { deposit: null }, { terms: { some: { OR: [{ operatingCosts: null }, { heatingCosts: null }] } } },
      ] },
      select: { id: true, unit: { select: { label: true, property: { select: { name: true } } } } },
      orderBy: { startsOn: "desc" },
    }),
  ]);
  const { report, totals, arrears, vacantUnits } = data;
  const canEdit = session.user.role === "ADMIN";
  const asOf = displayDate(report.asOf);
  const topics = Number(arrears.length > 0) + Number(vacantUnits.length > 0) + Number(incompleteLeases.length > 0);
  const lastDay = new Date(report.end.getTime() - 86_400_000);
  // Anteil der eingegangenen Zahlungen an der gebuchten Sollmiete, für den Balken auf 0 bis 100 begrenzt.
  const share = report.scheduled.gt(0) ? report.received.div(report.scheduled).times(100) : null;
  const shareWidth = share ? Math.min(100, Math.max(0, share.toNumber())).toFixed(1) + "%" : "0%";
  const finance = "/finanzen" + selection.query;

  return <>
    <section className="grid gap-5 rounded-3xl bg-primary p-6 text-primary-foreground sm:flex sm:flex-wrap sm:items-center sm:justify-between sm:p-8">
      <div className="grid min-w-0 flex-1 gap-2 sm:min-w-80">
        <h1 className="grid gap-1 break-words text-2xl font-extrabold leading-tight tracking-tight sm:text-[2rem]">
          <span className="text-sm font-semibold tracking-normal text-[#cdede8]">Dashboard · {displayPeriod(report.start, lastDay)}</span>
          {headline(totals.units, topics)}
        </h1>
        <p className="text-[#cdede8]">
          {totals.rented} von {totals.units} Einheiten sind vermietet. Im Zeitraum sind <span className="tabular-nums">{euro(report.received)}</span> eingegangen.
        </p>
      </div>
      {totals.units > 0 && <Link href={finance} className="inline-flex min-h-12 w-fit items-center rounded-full bg-card px-6 font-bold text-primary hover:bg-primary-soft">
        {canEdit && selection.propertyId ? "Zahlung erfassen" : "Zu den Finanzen"}
      </Link>}
    </section>
    {steps.some((step) => !step.done) && <OnboardingChecklist steps={steps} canEdit={canEdit} />}
    <PeriodFilter href="/dashboard" selection={selection} properties={properties} />
    <section aria-labelledby="zu-tun" className="grid gap-4">
      <h2 id="zu-tun" className="text-lg font-bold">Was ist zu tun?</h2>
      {!topics && <p className="rounded-2xl bg-card p-5 text-sm text-muted-foreground">Keine Rückstände und kein Leerstand zum {asOf}.</p>}
      {topics > 0 && <div className="grid gap-4 lg:grid-cols-2">
        {incompleteLeases.length > 0 && <article className="grid content-start gap-4 rounded-2xl bg-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning"><CircleAlert className="size-5" /></span>
            <div className="min-w-0"><h3 className="font-bold">Offene Vertragsangaben ({incompleteLeases.length})</h3>
              <p className="text-sm text-muted-foreground">Nebenkosten bzw. Kaution offen</p></div>
          </div>
          <RecordList empty="" records={incompleteLeases.slice(0, shown).map((lease) => ({
            href: `/mietvertraege/${lease.id}`, title: `${lease.unit.property.name} · ${lease.unit.label}`, status: "Angaben ergänzen",
          }))} />
        </article>}
        {arrears.length > 0 && <article className="grid content-start gap-4 rounded-2xl bg-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-danger-soft text-danger"><CircleAlert className="size-5" /></span>
            <div className="min-w-0">
              <h3 className="font-bold">Überfällige Mieten ({arrears.length})</h3>
              <p className="text-sm text-muted-foreground">zusammen <span className="tabular-nums">{euro(report.overdue)}</span> überfällig</p>
            </div>
          </div>
          <ul className="grid gap-2">
            {arrears.slice(0, shown).map((row) => <li key={row.id}>
              <Link href={`/mietvertraege/${row.leaseId}`} className="flex min-h-14 items-center gap-3 rounded-xl bg-surface px-4 py-3 hover:bg-primary-soft">
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span className="break-words font-semibold">{row.lease.unit.property.name} · {row.lease.unit.label}</span>
                  <span className="text-sm text-muted-foreground">Miete {row.period.toISOString().slice(0, 7)} · fällig seit {displayDate(row.dueOn)}</span>
                </div>
                <StatusBadge tone="danger"><span className="tabular-nums">{euro(row.open)}</span></StatusBadge>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </Link>
            </li>)}
          </ul>
          <Link href={finance} className="w-fit text-sm font-semibold text-primary underline">
            {arrears.length > shown ? `Alle ${arrears.length} Rückstände in Finanzen anzeigen` : "Zu den Finanzen"}
          </Link>
        </article>}
        {vacantUnits.length > 0 && <article className="grid content-start gap-4 rounded-2xl bg-card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span aria-hidden="true" className="grid size-11 shrink-0 place-items-center rounded-xl bg-warning-soft text-warning"><House className="size-5" /></span>
            <div className="min-w-0">
              <h3 className="font-bold">Leerstehende Einheiten ({vacantUnits.length})</h3>
              <p className="text-sm text-muted-foreground">zum {asOf} ohne laufenden Mietvertrag</p>
            </div>
          </div>
          <RecordList empty="" records={vacantUnits.slice(0, shown).map((unit) => ({
            href: `/einheiten/${unit.id}`, title: `${unit.propertyName} · ${unit.label}`, status: "Leerstehend",
          }))} />
          <div className="flex flex-wrap items-center gap-4">
            {canEdit && <Link href={`/einheiten/${vacantUnits[0].id}/vertrag-anlegen`}
              className="inline-flex min-h-11 items-center rounded-full border-2 border-primary px-5 text-sm font-bold text-primary hover:bg-primary-soft">Mietvertrag anlegen</Link>}
            {vacantUnits.length > shown && <Link href="/immobilien" className="text-sm font-semibold text-primary underline">Alle Immobilien anzeigen</Link>}
          </div>
        </article>}
      </div>}
    </section>
    <Section title="Dein Zeitraum in Zahlen">
      <KpiTiles items={[
        { label: "Vermietet", value: `${totals.rented} von ${totals.units}`, tone: "neutral",
          hint: `Einheiten in ${data.inventory.length} ${data.inventory.length === 1 ? "Immobilie" : "Immobilien"}` },
        { label: "Leerstand", value: totals.vacant, tone: totals.vacant ? "warning" : "success",
          hint: totals.vacant === 1 ? "Einheit leerstehend" : "Einheiten leerstehend" },
        { label: "Cashflow", value: euro(report.cashflow), tone: report.cashflow.isNegative() ? "danger" : "neutral",
          hint: `Eingänge ${euro(report.received)} · Ausgaben ${euro(report.spent)}` },
        { label: "Rückstände", value: euro(report.overdue), tone: report.overdue.gt(0) ? "danger" : "success",
          hint: `zum ${asOf} · offen gesamt ${euro(report.open)}` },
      ]} />
      {share && <div className="grid gap-2">
        <div aria-hidden="true" className="h-3 overflow-hidden rounded-full bg-border"><div className="h-3 rounded-full bg-primary" style={{ width: shareWidth }} /></div>
        <p className="text-sm text-muted-foreground tabular-nums">
          {share.toFixed(0)} % der gebuchten Sollmiete von {euro(report.scheduled)} sind eingegangen.
        </p>
      </div>}
    </Section>
    <Valuation id={selection.propertyId} />
    <Section title="Objektübersicht"><RecordList records={data.inventory.map((item) => ({ href: `/immobilien/${item.id}`, title: item.name,
      subtitle: item.city + " · " + item.units + " Einheiten", status: item.rented + " vermietet" }))} empty="Für die Auswahl sind keine Immobilien vorhanden." /></Section>
  </>;
}
