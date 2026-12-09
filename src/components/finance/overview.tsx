import { Section } from "@/components/stammdaten/views";
import { KpiTiles } from "@/components/dashboard/kpi";
import { displayDate, displayDecimal, displayPeriod } from "@/modules/stammdaten/presentation";
import type { financeReport } from "@/modules/finance/report";
import type { financeSelection } from "@/modules/finance/presentation";
import { Button } from "@/components/ui/button";

export const euro = (value: Parameters<typeof displayDecimal>[0]) => displayDecimal(value, "€");

export function FinanceTotals({ report }: { report: Awaited<ReturnType<typeof financeReport>> }) {
  const lastDay = new Date(report.end.getTime() - 86_400_000);
  const asOf = displayDate(report.asOf);
  return <Section title="Soll, Ist und Cashflow">
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted-foreground">
      <h3 className="font-medium">Berichtszeitraum {displayPeriod(report.start, lastDay)}</h3>
      <h3 className="font-medium">Stichtag {asOf}</h3>
    </div>
    <KpiTiles items={[
      { label: "Sollmiete", value: euro(report.scheduled), tone: "neutral", hint: "gebucht, aktuelle Revisionen" },
      { label: "Eingänge", value: euro(report.received), tone: "neutral", hint: "Zahlungseingänge netto" },
      { label: "Ausgaben", value: euro(report.spent), tone: "neutral", hint: "netto im Zeitraum" },
      { label: "Cashflow", value: euro(report.cashflow), tone: report.cashflow.isNegative() ? "danger" : "success", hint: "Eingänge minus Ausgaben" },
      { label: "Offene Forderungen", value: euro(report.open), tone: report.open.gt(0) ? "warning" : "success", hint: `zum ${asOf}` },
      { label: "Rückstände", value: euro(report.overdue), tone: report.overdue.gt(0) ? "danger" : "success", hint: `überfällig zum ${asOf}` },
    ]} />
  </Section>;
}

export function PeriodFilter({ href, selection, properties, view }: {
  href: string; selection: ReturnType<typeof financeSelection>; properties: { id: string; name: string }[]; view?: string;
}) {
  const field = "min-h-11 min-w-0 w-full rounded-xl border border-border bg-card px-3";
  return <form method="get" action={href} className="grid items-end gap-3 rounded-2xl bg-card p-4 sm:grid-cols-2 lg:grid-cols-4">
    {view && <input type="hidden" name="ansicht" value={view} />}
    <label className="grid gap-2 text-sm">Monat / Jahr<input className={field} name="monat" type="month" defaultValue={selection.selected} required /></label>
    <label className="grid gap-2 text-sm">Zeitraum<select className={field} name="zeitraum" defaultValue={selection.scope}><option value="monat">Monat</option><option value="jahr">Jahr</option></select></label>
    <label className="grid gap-2 text-sm">Immobilie<select className={field} name="objekt" defaultValue={selection.propertyId ?? ""}><option value="">Alle Immobilien</option>{properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <Button type="submit">Anwenden</Button>
  </form>;
}
