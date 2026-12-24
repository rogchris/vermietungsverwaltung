import { notFound } from "next/navigation";
import { propertyFields } from "@/components/stammdaten/fields";
import { MasterForm } from "@/components/stammdaten/form";
import { ActionLink, Details, Notice, PageTitle, RecordList, Section } from "@/components/stammdaten/views";
import { requireAccess } from "@/modules/authentication/access";
import { Valuation } from "@/components/valuation";
import { propertyDetail } from "@/modules/properties/service";
import { states } from "@/modules/properties/validation";
import { displayDate, displayDecimal, propertyTypes, unitStatuses } from "@/modules/stammdaten/presentation";
import { allocationKeyAction, archivePropertyAction, saveBankFinancingAction, updatePropertyAction } from "../../actions";
import { allocationKeys, operatingCostTypes } from "@/modules/finance/presentation";
import { choices } from "@/modules/stammdaten/presentation";
import { detailId, type DetailProps } from "../../routing";

export default async function PropertyPage({ params, searchParams }: DetailProps) {
  const [session, query] = await Promise.all([requireAccess(), searchParams]);
  const id = await detailId(params);
  const property = await propertyDetail(id);
  if (!property) notFound();
  const href = `/immobilien/${id}`;
  const canManage = session.user.role === "ADMIN";
  const canEdit = canManage && !property.archivedAt;
  const editing = canEdit && query.bearbeiten === "1";
  const version = { version: String(property.version) };
  const financing = property.bankFinancing && typeof property.bankFinancing === "object" && !Array.isArray(property.bankFinancing)
    ? property.bankFinancing as Record<string, unknown> : {};
  const moneyField = (value: unknown) => value == null ? "" : typeof value === "number" ? value.toFixed(2) : String(value);

  return <>
    <PageTitle title={property.name} description={property.archivedAt ? "Archivierte Immobilie" : propertyTypes[property.type]}
      back={{ href: "/immobilien", label: "Immobilien" }}
      action={canEdit && !editing && <ActionLink href={href + "?bearbeiten=1"}>Immobilie bearbeiten</ActionLink>} />
    <Notice value={query.meldung} />
    <div className="flex flex-wrap gap-3"><ActionLink href={"/dokumente?objekt=" + id}>Dokumente und Objektfotos</ActionLink>
      {property.acquisitionSource && <ActionLink href={"/ankauf/" + property.acquisitionSource.id}>Kaufarchiv öffnen</ActionLink>}
    </div>
    <Section title={editing ? "Objektdaten bearbeiten" : "Objektdaten"}>
      {editing ? <MasterForm key={property.version} action={updatePropertyAction.bind(null, id)} fields={propertyFields(property)} hidden={version} cancel={href} /> :
        <Details entries={[
          ["Anschrift", `${property.street} ${property.houseNumber}\n${property.postalCode} ${property.city}`],
          ["Bundesland", states[property.state as keyof typeof states] ?? property.state],
          ["Baujahr", property.builtYear], ["Wohnfläche", displayDecimal(property.livingArea, "m²")],
          ["Grundstücksfläche", displayDecimal(property.landArea, "m²")],
          ["Kaufdatum", displayDate(property.purchaseDate)], ["Kaufpreis", displayDecimal(property.purchasePrice, "€")],
          ["Beschreibung", property.description || null],
        ]} />}
    </Section>
    {query.finanzierung && <p role={query.finanzierung === "gespeichert" ? "status" : "alert"} className="rounded-xl bg-surface p-3 text-sm">
      {query.finanzierung === "gespeichert" ? "Finanzierungsangaben Version 2 gespeichert." : "Finanzierungsangaben konnten nicht gespeichert werden. Prüfe Geldbeträge, Stichtag und Version."}
    </p>}
    {canEdit && !editing && <Section title="Finanzierung für Portfolio-Summe">
      <p className="mb-3 text-sm text-muted-foreground">Die Angaben fließen nur als anonymisierte Summen in den ImmoRadar-Export ein. Version 1 bleibt lesbar; beim Speichern wird auf Version 2 umgestellt.</p>
      <form action={saveBankFinancingAction.bind(null, id)} className="grid max-w-2xl gap-3 sm:grid-cols-2">
        <input type="hidden" name="version" value={String(property.version)} />
        <label className="grid gap-1 text-sm">Stand vom<input required type="date" name="reportedOn" defaultValue={String(financing.reportedOn ?? "")} className="rounded border border-border p-2" /></label>
        <label className="grid gap-1 text-sm">Darlehensstand, €<input inputMode="decimal" name="balance" defaultValue={moneyField(financing.balance)} className="rounded border border-border p-2" /></label>
        <label className="grid gap-1 text-sm">Kreditrate pro Monat, €<input inputMode="decimal" name="monthlyPayment" defaultValue={moneyField(financing.monthlyPayment)} className="rounded border border-border p-2" /></label>
        <label className="grid gap-1 text-sm">Laufende Eigentümerkosten pro Monat, €<input inputMode="decimal" name="monthlyOwnerCosts" defaultValue={moneyField(financing.monthlyOwnerCosts)} className="rounded border border-border p-2" /></label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="rentIsNet" defaultChecked={financing.rentIsNet === true} />Miete ist bereits um Mietausfall und Kosten bereinigt (Mietpool)</label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="approximate" defaultChecked={financing.approximate === true} />Angaben sind Näherungswerte</label>
        <button className="w-fit rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground sm:col-span-2">Finanzierung Version 2 speichern</button>
      </form>
    </Section>}
    <Section title="Einheiten">
      {canEdit && <div><ActionLink href={href + "/einheit-anlegen"}>Einheit anlegen</ActionLink></div>}
      <RecordList records={property.units.map((unit) => ({
        href: `/einheiten/${unit.id}`, title: unit.label, subtitle: displayDecimal(unit.livingArea, "m²"),
        status: unitStatuses[unit.leases.length ? "RENTED" : unit.status],
      }))} empty="Für diese Immobilie sind noch keine Einheiten erfasst." />
    </Section>
    <Section title="Nebenkosten">
      <p className="text-sm text-muted-foreground">Verteilerschlüssel je Kostenart. Ohne Eintrag wird nach Wohnfläche verteilt. Heizkosten kommen aus der Abrechnung des Messdienstes.</p>
      <ul aria-label="Verteilerschlüssel" className="grid gap-2 text-sm sm:grid-cols-2">
        {(Object.keys(operatingCostTypes) as (keyof typeof operatingCostTypes)[]).filter((type) => type !== "HEATING").map((type) => {
          const key = property.allocationKeys.find((row) => row.costType === type)?.key;
          return <li key={type} className="flex justify-between gap-3 rounded-xl bg-surface px-4 py-3">
            <span className="min-w-0 break-words">{operatingCostTypes[type]}</span>
            <span className={key ? "font-semibold" : "text-muted-foreground"}>{key ? allocationKeys[key] : "Wohnfläche (Standard)"}</span>
          </li>;
        })}
      </ul>
      <div><ActionLink href={`/abrechnung?objekt=${id}`}>Nebenkostenabrechnung</ActionLink></div>
      {canEdit && <details className="rounded-xl bg-surface p-4"><summary className="cursor-pointer font-medium">Verteilerschlüssel ändern</summary>
        <div className="mt-4"><MasterForm action={allocationKeyAction.bind(null, id)} fields={[
          { name: "costType", label: "Kostenart", type: "select", required: true, options: choices(operatingCostTypes).filter((item) => item.value !== "HEATING") },
          { name: "key", label: "Verteilerschlüssel", type: "select", required: true, options: choices(allocationKeys) },
        ]} submit="Schlüssel speichern" /></div>
      </details>}
    </Section>
    {!editing && <Valuation id={id} edit={canEdit} message={query.bewertung} />}
    {canManage && !editing && <Section title="Archiv">
      <MasterForm key={property.version} action={archivePropertyAction.bind(null, id, !property.archivedAt)} hidden={version}
        submit={property.archivedAt ? "Immobilie reaktivieren" : "Immobilie archivieren"}
        confirmation={property.archivedAt ? "Immobilie reaktivieren?" : "Immobilie archivieren? Die Historie bleibt erhalten."} />
    </Section>}
  </>;
}
