import { Fragment } from "react";
import Link from "next/link";
import { requireAccess } from "@/modules/authentication/access";
import { berlinToday } from "@/modules/stammdaten/calendar";
import { categories, operatingCostTypes, financeSelection, financeView, financeViewQuery, receivableTone, type FinanceView } from "@/modules/finance/presentation";
import { balance, dueAmount, sumAmounts } from "@/modules/finance/calculation";
import { financeOptions, financeReport } from "@/modules/finance/report";
import { displayDate, choices } from "@/modules/stammdaten/presentation";
import { ActionLink, Details, Notice, PageTitle, Section, NoticeBox } from "@/components/stammdaten/views";
import { MasterForm, type Field } from "@/components/stammdaten/form";
import { StatusBadge } from "@/components/ui/status-badge";
import { FinanceTotals, PeriodFilter, euro } from "@/components/finance/overview";
import { FinanceTable, FinanceTabs, amountCell, cell } from "@/components/finance/tabs";
import { BankImportForm } from "./bank-import-form";
import type { Search } from "../routing";
import { allocationAction, correctionAction, costTypeAction, expenseAction, payoutAction, generateAction, paymentAction, reverseAction } from "./actions";

const amount = (name = "amount", label = "Betrag (EUR)", value?: string): Field => ({ name, label, value, required: true, type: "decimal" });
const reason: Field = { name: "reason", label: "Begründung", maxLength: 500, required: true };
const moneyDate = (name: string, label: string): Field => ({ name, label, value: berlinToday().toISOString().slice(0, 10), type: "date", required: true });
const periodLabel = (value: Date, kind?: string) => (kind === "SETTLEMENT" ? "Nachzahlung NK · " : "") + value.toISOString().slice(0, 7);
const costTypeFields: Field[] = [
  { name: "operatingCostType", label: "Kostenart (nur Betriebskosten)", type: "select", options: [{ value: "", label: "Keine Angabe" }, ...choices(operatingCostTypes)] },
  { name: "operatingCostNote", label: "Bezeichnung bei Sonstige", maxLength: 160 },
];
const empty = (message: string) => <p className="text-sm text-muted-foreground">{message}</p>;

export default async function FinancePage({ searchParams }: { searchParams: Search }) {
  const [session, params] = await Promise.all([requireAccess(), searchParams]);
  const selection = financeSelection(params);
  const [report, options] = await Promise.all([
    financeReport(selection.start, selection.months, selection.propertyId), financeOptions(selection.propertyId),
  ]);
  const canEdit = session.user.role === "ADMIN";
  const property = options.properties.find((item) => item.id === selection.propertyId);
  const view = financeView(params);
  // Formulare kehren in die Ansicht zurück, in der das Ergebnis sichtbar ist.
  const target = (to: FinanceView) => "/finanzen" + financeViewQuery(selection.query, to);
  const returnTo = target(view);
  const saved = typeof params.erstellt === "string" && /^\d{1,9}$/.test(params.erstellt) ? params.erstellt : null;
  const recordHidden = (to: FinanceView) => ({ returnTo: target(to), id: crypto.randomUUID(), propertyId: property?.id ?? "" });

  return <>
    <PageTitle title="Finanzen" description="Mietforderungen, Zahlungen und Ausgaben je Immobilie." />
    <PeriodFilter href="/finanzen" selection={selection} properties={options.properties} view={view === "forderungen" ? undefined : view} />
    <Notice value={params.meldung} />
    {saved !== null && <NoticeBox>{saved} neue Mietforderungen erzeugt.</NoticeBox>}
    <FinanceTotals report={report} />
    {canEdit && <Section title="Buchen">
      <p className="text-sm text-muted-foreground">Forderungen werden für {selection.selected} erzeugt. Zahlungen und Ausgaben erfordern einen Objektfilter.</p>
      <MasterForm action={generateAction} hidden={{ returnTo: target("forderungen"), period: selection.selected, propertyId: selection.propertyId ?? "" }} submit="Mietforderungen erzeugen" />
      {property && <div className="grid gap-5">
        <details className="rounded-xl bg-surface p-4"><summary className="cursor-pointer font-medium">Zahlung erfassen</summary>
          <div className="mt-4"><MasterForm action={paymentAction} hidden={recordHidden("zahlungen")} fields={[
            moneyDate("receivedOn", "Zahlungseingang"), amount(), { name: "note", label: "Verwendungszweck", maxLength: 500 },
          ]} submit="Zahlung speichern" /></div>
        </details>
        <details className="rounded-xl bg-surface p-4"><summary className="cursor-pointer font-medium">Ausgabe erfassen</summary>
          <div className="mt-4"><MasterForm action={expenseAction} hidden={recordHidden("ausgaben")} fields={[
            moneyDate("paidOn", "Ausgabedatum"), amount(),
            { name: "category", label: "Kostenkategorie", required: true, type: "select", options: choices(categories) },
            ...costTypeFields,
            { name: "unitId", label: "Einheit", type: "select", options: [{ value: "", label: "Gesamtes Objekt" }, ...property.units.map((item) => ({ value: item.id, label: item.label }))] },
            { name: "description", label: "Beschreibung", required: true, maxLength: 500 }, { name: "vendor", label: "Dienstleister", maxLength: 160 },
          ]} submit="Ausgabe speichern" /></div>
        </details>
      </div>}
    </Section>}
    <FinanceTabs query={selection.query} current={view}
      counts={{ forderungen: report.dues.length, zahlungen: report.payments.length, ausgaben: report.expenses.length }} />
    {view === "forderungen" && <>
      <Section title="Mietforderungen">
        {!report.dues.length ? empty("Für den Zeitraum wurden noch keine Forderungen erzeugt.") :
          <FinanceTable label="Mietforderungen im Zeitraum" columns={[{ label: "Mietverhältnis" }, { label: "Monat" }, { label: "Status zum Stichtag" },
            { label: "Offen zum Stichtag", numeric: true }, { label: "Soll", numeric: true }, { label: "Fällig am" }]}>
            {report.dues.map((row) => <Fragment key={row.id}>
              <tr>
                <td className={cell}><Link href={`/mietvertraege/${row.leaseId}`} className="break-words text-primary underline">{row.lease.unit.property.name} · {row.lease.unit.label}</Link></td>
                <td className={cell + " whitespace-nowrap tabular-nums"}>{periodLabel(row.period, row.kind)}</td>
                <td className={cell}><StatusBadge tone={receivableTone(row.status)}>{row.status}</StatusBadge></td>
                <td className={amountCell + " font-medium"}>{euro(row.open)}</td>
                <td className={amountCell}>{euro(dueAmount(row))}</td>
                <td className={cell + " whitespace-nowrap tabular-nums"}>{displayDate(row.dueOn)}</td>
              </tr>
              <tr className="border-b border-border last:border-b-0"><td colSpan={6} className="px-3 pb-3">
                <details><summary className="cursor-pointer text-sm text-primary">
                  {canEdit && !row.voidedOn && row.kind === "RENT" ? "Zusammensetzung, Korrektur und Storno" : "Zusammensetzung"}
                  <span className="sr-only"> · {row.lease.unit.label} · {periodLabel(row.period, row.kind)}</span>
                </summary>
                  <div className="mt-3 grid gap-4">
                    {row.kind === "SETTLEMENT" ? <Details entries={[["Nachzahlung aus der Nebenkostenabrechnung", euro(row.settlementAmount)], ["Stornogrund", row.voidReason]]} />
                      : <Details entries={[["Kaltmiete", euro(row.baseRent)], ["Betriebskosten", euro(row.operating)], ["Heizkosten", euro(row.heating)], ["Korrekturgrund", row.voidReason]]} />}
                    {canEdit && !row.voidedOn && row.kind === "RENT" && <>
                      <MasterForm action={correctionAction} hidden={{ id: row.id, returnTo }} submit="Ersatzforderung buchen" fields={[
                        amount("baseRent", "Kaltmiete (EUR)", row.baseRent.toFixed(2)), amount("operating", "Betriebskosten (EUR)", row.operating.toFixed(2)),
                        amount("heating", "Heizkosten (EUR)", row.heating.toFixed(2)), reason,
                      ]} />
                      <MasterForm action={reverseAction.bind(null, "receivable")} hidden={{ id: row.id, returnTo }} fields={[reason]} submit="Forderung stornieren" confirmation="Forderung stornieren?" />
                    </>}
                  </div>
                </details>
              </td></tr>
            </Fragment>)}
          </FinanceTable>}
      </Section>
      <Section title="Rückstände">
        {!report.arrears.length ? empty("Zum Stichtag sind keine überfälligen offenen Forderungen erfasst.") :
          <FinanceTable compact label={"Rückstände zum " + displayDate(report.asOf)} columns={[{ label: "Mietverhältnis" }, { label: "Offen", numeric: true }, { label: "Monat" }, { label: "Fällig seit" }]}>
            {report.arrears.map((row) => <tr key={row.id} className="border-b border-border last:border-b-0">
              <td className={cell}><Link href={`/mietvertraege/${row.leaseId}`} className="break-words text-primary underline">{row.lease.unit.property.name} · {row.lease.unit.label}</Link></td>
              <td className={amountCell + " font-semibold text-danger"}>{euro(row.open)}</td>
              <td className={cell + " whitespace-nowrap tabular-nums"}>{periodLabel(row.period, row.kind)}</td>
              <td className={cell + " whitespace-nowrap tabular-nums"}>{displayDate(row.dueOn)}</td>
            </tr>)}
          </FinanceTable>}
      </Section>
    </>}
    {view === "zahlungen" && <Section title="Zahlungen">
      {canEdit && (property ? <details className="min-w-0 rounded-xl bg-surface p-4">
        <summary className="cursor-pointer font-medium">Bankabgleich</summary>
        <div className="mt-4"><BankImportForm key={property.id} propertyId={property.id} /></div>
      </details> : <p className="text-sm text-muted-foreground">Wähle ein Objekt für den Bankabgleich aus.</p>)}
      <p className="text-sm text-muted-foreground">Die Liste zeigt Zahlungen und Stornos im Berichtszeitraum. Guthaben und Zuordnungen zeigen den aktuellen Buchungsstand.</p>
      {!report.payments.length && empty("Keine Zahlungen oder Stornos im gewählten Zeitraum.")}
      {report.payments.map((row) => {
        const available = row.amount.minus(sumAmounts(row.allocations.filter((item) => !item.voidedOn))).minus(row.paidOutAmount ?? 0);
        const credit = row.origin === "SETTLEMENT_CREDIT";
        return <article key={row.id} className="grid gap-3 rounded-xl bg-surface p-4">
          <h3 className="break-words font-semibold">{row.property.name} · {displayDate(row.receivedOn)} · {euro(row.amount)}</h3>
          <Details entries={[["Verwendungszweck", row.note || null], [credit ? "Noch nicht verrechnet" : "Aktuell nicht zugeordnet", row.voidedOn ? "Storniert" : euro(available)],
            ["Ausgezahlt", row.paidOutOn && row.paidOutAmount ? displayDate(row.paidOutOn) + " · " + euro(row.paidOutAmount) : null],
            ["Storno", row.voidedOn ? displayDate(row.voidedOn) + " · " + row.voidReason : null]]} />
          {row.allocations.map((item) => <div key={item.id} className="border-t border-border pt-2 text-sm">
            {periodLabel(item.receivable.period, item.receivable.kind)} · {euro(item.amount)}{item.voidedOn && " · storniert"}
            {canEdit && !item.voidedOn && <details className="mt-2"><summary className="cursor-pointer text-primary">Zuordnung lösen</summary>
              <MasterForm action={reverseAction.bind(null, "allocation")} fields={[reason]} hidden={{ id: item.id, returnTo }} submit="Zuordnung stornieren" confirmation="Zuordnung lösen?" />
            </details>}
          </div>)}
          {canEdit && !row.voidedOn && <details><summary className="cursor-pointer text-sm text-primary">Zahlung bearbeiten</summary>
            <div className="mt-3 grid gap-4">
              {property?.id !== row.propertyId ? <ActionLink href={"/finanzen?monat=" + selection.selected + "&objekt=" + row.propertyId + (selection.scope === "jahr" ? "&zeitraum=jahr" : "") + "&ansicht=zahlungen"}>Objekt zum Zuordnen auswählen</ActionLink> :
                available.gt(0) && options.openDues.length > 0 && <MasterForm action={allocationAction.bind(null, row.id)} hidden={{ id: crypto.randomUUID(), returnTo }} submit="Betrag zuordnen" fields={[
                  { name: "receivableId", label: "Forderung", required: true, type: "select", options: options.openDues.map((due) => ({ value: due.id, label: due.lease.unit.label + " · " + periodLabel(due.period, due.kind) + " · " + euro(balance(due, sumAmounts(due.allocations))) })) }, amount(),
                ]} />}
              {credit ? available.gt(0) && !row.paidOutOn && <MasterForm action={payoutAction} hidden={{ paymentId: row.id, returnTo }} submit="Guthaben auszahlen"
                fields={[moneyDate("paidOutOn", "Auszahlungsdatum")]} confirmation={`Restguthaben von ${euro(available)} als ausgezahlt buchen?`} />
                : <MasterForm action={reverseAction.bind(null, "payment")} fields={[reason]} hidden={{ id: row.id, returnTo }} submit="Zahlung stornieren" confirmation="Zahlung samt Zuordnungen stornieren?" />}
            </div>
          </details>}
        </article>;
      })}
    </Section>}
    {view === "ausgaben" && <Section title="Ausgaben">
      {!report.expenses.length ? empty("Keine Ausgaben oder Stornos im gewählten Zeitraum.") :
        <FinanceTable label="Ausgaben im Zeitraum" columns={[{ label: "Beschreibung" }, { label: "Betrag", numeric: true }, { label: "Datum" },
          { label: "Kategorie" }, { label: "Objekt / Einheit" }]}>
          {report.expenses.map((row) => <Fragment key={row.id}>
            <tr className={canEdit && !row.voidedOn ? undefined : "border-b border-border last:border-b-0"}>
              <td className={cell}><span className="break-words font-medium">{row.description}</span>
                {row.vendor && <span className="block text-xs text-muted-foreground">{row.vendor}</span>}
                {row.voidedOn && <span className="mt-1 block text-xs text-muted-foreground"><StatusBadge tone="muted">Storniert</StatusBadge> {displayDate(row.voidedOn)} · {row.voidReason}</span>}
                <Link href={"/dokumente?objekt=" + row.propertyId + "&ausgabe=" + row.id} className="mt-1 block w-fit text-xs text-primary underline">Belege zur Ausgabe</Link>
              </td>
              <td className={amountCell + (row.voidedOn ? " text-muted-foreground line-through" : "")}>{euro(row.amount)}</td>
              <td className={cell + " whitespace-nowrap tabular-nums"}>{displayDate(row.paidOn)}</td>
              <td className={cell}>{categories[row.category]}
                {row.category === "OPERATING" && <span className="block text-xs text-muted-foreground">
                  {row.operatingCostType ? (row.operatingCostType === "OTHER" && row.operatingCostNote) || operatingCostTypes[row.operatingCostType] : "Kostenart fehlt"}
                </span>}
              </td>
              <td className={cell}>{row.property.name}{row.unit && " · " + row.unit.label}</td>
            </tr>
            {canEdit && !row.voidedOn && <tr className="border-b border-border last:border-b-0"><td colSpan={5} className="px-3 pb-3">
              {row.category === "OPERATING" && !row.operatingCostType && <details className="mb-2"><summary className="cursor-pointer text-sm text-primary">Kostenart nachtragen<span className="sr-only"> · {row.description}</span></summary>
                <MasterForm action={costTypeAction} fields={costTypeFields.map((field) => ({ ...field, required: field.name === "operatingCostType" }))} hidden={{ id: row.id, returnTo }} submit="Kostenart speichern" />
              </details>}
              <details><summary className="cursor-pointer text-sm text-primary">Ausgabe stornieren<span className="sr-only"> · {row.description}</span></summary>
                <MasterForm action={reverseAction.bind(null, "expense")} fields={[reason]} hidden={{ id: row.id, returnTo }} submit="Ausgabe stornieren" confirmation="Ausgabe stornieren?" />
              </details>
            </td></tr>}
          </Fragment>)}
        </FinanceTable>}
    </Section>}
  </>;
}
