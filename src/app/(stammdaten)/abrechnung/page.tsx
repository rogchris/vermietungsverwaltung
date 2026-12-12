import { requireAccess } from "@/modules/authentication/access";
import { berlinToday } from "@/modules/stammdaten/calendar";
import { displayDate } from "@/modules/stammdaten/presentation";
import { idSchema } from "@/modules/stammdaten/validation";
import { settlementDeadline, settlementDraft } from "@/modules/settlement/calculation";
import { loadDraftInput, loadSettlementReview, openAdvances, settlementHistory, settlementProperties } from "@/modules/settlement/loader";
import { yearSchema } from "@/modules/settlement/validation";
import { Notice, PageTitle, Section } from "@/components/stammdaten/views";
import { MasterForm } from "@/components/stammdaten/form";
import { StatusBadge } from "@/components/ui/status-badge";
import { euro } from "@/components/finance/overview";
import { Button } from "@/components/ui/button";
import { SettlementCosts, SettlementHints, StatementCard } from "@/components/settlement/draft";
import { SettlementReview } from "@/components/settlement/review";
import type { Search } from "../routing";
import { finalizeAction, heatingAction, pdfAction, voidAction } from "./actions";

const field = "min-h-11 min-w-0 w-full rounded-xl border border-border bg-card px-3";

export default async function SettlementPage({ searchParams }: { searchParams: Search }) {
  // Erst autorisieren, dann Daten lesen.
  const [session, params] = await Promise.all([requireAccess(), searchParams]);
  const properties = await settlementProperties();
  const currentYear = berlinToday().getUTCFullYear();
  const parsedYear = yearSchema.safeParse(params.jahr);
  const year = parsedYear.success ? parsedYear.data : currentYear - 1;
  const parsedProperty = idSchema.safeParse(params.objekt);
  const property = parsedProperty.success ? properties.find((row) => row.id === parsedProperty.data) : undefined;
  const canEdit = session.user.role === "ADMIN";
  // Die letzten sechs Jahre und das gewählte Jahr, damit eine ältere Auswahl sichtbar bleibt.
  const years = [...new Set([...Array.from({ length: 6 }, (_, index) => currentYear - index), year])].sort((a, b) => b - a);

  const filter = <form method="get" action="/abrechnung" className="grid items-end gap-3 rounded-2xl bg-card p-4 sm:grid-cols-3">
    <label className="grid gap-2 text-sm">Immobilie<select className={field} name="objekt" defaultValue={property?.id ?? ""} required>
      <option value="" disabled>Bitte wählen</option>{properties.map((row) => <option key={row.id} value={row.id}>{row.name}{row.archived ? " (archiviert)" : ""}</option>)}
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

  const history = await settlementHistory(property.id, year);
  const active = history.find((row) => !row.voidedOn);
  const [review, open] = await Promise.all([
    active ? null : loadSettlementReview(property.id, year),
    active ? null : openAdvances(property.id, year),
  ]);
  const input = review?.input ?? await loadDraftInput(property.id, year);
  const closed = year < currentYear;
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
    <SettlementHints blockers={draft.blockers} warnings={draft.warnings} heatingDifference={active ? draft.heatingDifference : null} />
    {review && <SettlementReview review={review} draft={draft} propertyId={property.id} />}
    <SettlementCosts draft={draft} />
    {history.length > 0 && <Section title="Festgeschriebene Abrechnungen">
      <ul className="grid gap-3">{history.map((row) => <li key={row.id} className="grid gap-2 rounded-xl bg-surface p-4 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <strong>Fassung {row.version} · festgeschrieben am {displayDate(row.settledOn)}</strong>
          {row.voidedOn ? <StatusBadge tone="muted">Storniert</StatusBadge> : <StatusBadge tone="success">Gültig</StatusBadge>}
        </div>
        {row.voidedOn && <p className="text-muted-foreground">Storniert am {displayDate(row.voidedOn)} · {row.voidReason}</p>}
        {canEdit && !row.voidedOn && <details><summary className="cursor-pointer text-primary">Abrechnung stornieren</summary>
          <div className="mt-3"><MasterForm action={voidAction} hidden={{ id: row.id, returnTo }} fields={[{ name: "reason", label: "Begründung", required: true, maxLength: 500 }]}
            submit="Abrechnung stornieren" confirmation="Abrechnung stornieren? Nachzahlungen und Guthaben dieser Fassung werden ebenfalls storniert." /></div>
        </details>}
        <ul className="grid gap-1">{row.statements.map((statement) => <li key={statement.id} className="flex flex-wrap justify-between gap-2">
          <span>{statement.lease.unit.label}</span>
          <span className="flex flex-wrap items-center gap-3"><span className="tabular-nums">{statement.result.isNegative() ? "Guthaben " : "Nachzahlung "}{euro(statement.result.abs())}</span>
            <MasterForm action={pdfAction} hidden={{ statementId: statement.id, propertyId: property.id, year: String(year) }} submit={`PDF erstellen · ${statement.lease.unit.label}`} /></span>
        </li>)}</ul>
      </li>)}</ul>
    </Section>}
    {!active && <>
    {draft.statements.map((statement) => <StatementCard key={statement.leaseId} statement={statement} unitLabel={unitLabel(statement.unitId)} open={open?.[statement.leaseId]}
      heating={canEdit && heatingLeases.has(statement.leaseId) ? { action: heatingAction, hidden: { leaseId: statement.leaseId, year: String(year), returnTo },
        value: input.heating[statement.leaseId]?.toFixed(2) } : undefined} />)}
    {canEdit && draft.statements.length > 0 && <Section title="Festschreiben">
      {!closed ? <p className="text-sm text-muted-foreground">Das Jahr {year} ist noch nicht abgeschlossen. Festschreiben ist ab dem 1. Januar {year + 1} möglich.</p>
        : draft.blockers.length ? <p className="text-sm text-danger">Kläre zuerst die offenen Punkte oben.</p>
        : <MasterForm action={finalizeAction} hidden={{ propertyId: property.id, year: String(year), returnTo }} submit="Abrechnung festschreiben"
          confirmation="Die Abrechnung wird unveränderlich gespeichert. Nachzahlungen werden als Forderung gebucht, Guthaben als Gutschrift." />}
    </Section>}
    </>}
  </>;
}
