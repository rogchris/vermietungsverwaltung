import { requireAccess } from "@/modules/authentication/access";
import { berlinToday } from "@/modules/stammdaten/calendar";
import { displayDate } from "@/modules/stammdaten/presentation";
import { idSchema } from "@/modules/stammdaten/validation";
import { settlementDeadline, settlementDraft } from "@/modules/settlement/calculation";
import { loadDraftInput, openAdvances, settlementProperties } from "@/modules/settlement/loader";
import { yearSchema } from "@/modules/settlement/validation";
import { Notice, PageTitle } from "@/components/stammdaten/views";
import { Button } from "@/components/ui/button";
import { SettlementCosts, SettlementHints, StatementCard } from "@/components/settlement/draft";
import type { Search } from "../routing";
import { heatingAction } from "./actions";

const field = "min-h-11 min-w-0 w-full rounded-xl border border-border bg-card px-3";

export default async function SettlementPage({ searchParams }: { searchParams: Search }) {
  const [session, params, properties] = await Promise.all([requireAccess(), searchParams, settlementProperties()]);
  const currentYear = berlinToday().getUTCFullYear();
  const parsedYear = yearSchema.safeParse(params.jahr);
  const year = parsedYear.success ? parsedYear.data : currentYear - 1;
  const parsedProperty = idSchema.safeParse(params.objekt);
  const property = parsedProperty.success ? properties.find((row) => row.id === parsedProperty.data) : undefined;
  const canEdit = session.user.role === "ADMIN";
  const years = Array.from({ length: 6 }, (_, index) => currentYear - index);

  const filter = <form method="get" action="/abrechnung" className="grid items-end gap-3 rounded-2xl bg-card p-4 sm:grid-cols-3">
    <label className="grid gap-2 text-sm">Immobilie<select className={field} name="objekt" defaultValue={property?.id ?? ""} required>
      <option value="" disabled>Bitte wählen</option>{properties.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
    </select></label>
    <label className="grid gap-2 text-sm">Abrechnungsjahr<select className={field} name="jahr" defaultValue={String(year)}>
      {years.map((value) => <option key={value} value={value}>{value}</option>)}
    </select></label>
    <Button type="submit">Anzeigen</Button>
  </form>;
  const title = <PageTitle title="Nebenkostenabrechnung" description="Betriebs- und Heizkosten je Mietverhältnis abrechnen. Berechnungshilfe – bitte vor Versand prüfen." />;
  if (!property) return <>{title}{filter}
    <p className="text-sm text-muted-foreground">{properties.length ? "Wähle eine Immobilie und das Abrechnungsjahr." : "Lege zuerst eine Immobilie an."}</p>
  </>;

  const [input, open] = await Promise.all([loadDraftInput(property.id, year), openAdvances(property.id, year)]);
  const draft = settlementDraft(input);
  const deadline = settlementDeadline(year);
  const warnFrom = new Date(Date.UTC(year + 1, 9, 1));
  const today = berlinToday();
  const returnTo = `/abrechnung?objekt=${property.id}&jahr=${year}`;
  const unitLabel = (id: string) => input.units.find((unit) => unit.id === id)?.label ?? "Einheit";
  const heatingLeases = new Set(input.leases.filter((lease) => lease.terms.some((term) => term.heatingMode === "ADVANCE")).map((lease) => lease.id));

  return <>
    {title}
    {filter}
    <Notice value={params.meldung} />
    <p className={"rounded-2xl px-4 py-3 text-sm font-medium " + (today >= warnFrom ? "bg-warning-soft text-warning" : "bg-card text-muted-foreground")}>
      Abrechnung {year} für {property.name}: zustellen bis {displayDate(deadline)}.
    </p>
    <SettlementHints blockers={draft.blockers} warnings={draft.warnings} heatingDifference={draft.heatingDifference} />
    <SettlementCosts draft={draft} />
    {draft.statements.map((statement) => <StatementCard key={statement.leaseId} statement={statement} unitLabel={unitLabel(statement.unitId)} open={open[statement.leaseId]}
      heating={canEdit && heatingLeases.has(statement.leaseId) ? { action: heatingAction, hidden: { leaseId: statement.leaseId, year: String(year), returnTo },
        value: input.heating[statement.leaseId]?.toFixed(2) } : undefined} />)}
  </>;
}
