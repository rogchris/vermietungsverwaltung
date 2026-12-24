import Link from "next/link";
import { notFound } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { PropertyType } from "@/generated/prisma/enums";
import { requireAccess } from "@/modules/authentication/access";
import { candidate, compareCandidate } from "@/modules/portfolio-transfer/candidate-service";
import { PageTitle, Section } from "@/components/stammdaten/views";
import { takeoverCandidateAction } from "../../actions";

const euro = (value: string | null) => value == null ? "Unbekannt" : new Prisma.Decimal(value).toFixed(2) + " €";
const labels = { actual_rent: "Ist-Miete", target_rent: "Soll-Miete" } as const;

export default async function CandidateDetail({ params, searchParams }: { params: Promise<{ candidateId: string }>; searchParams: Promise<{ fehler?: string; uebernommen?: string }> }) {
  const [session, route, query] = await Promise.all([requireAccess(), params, searchParams]);
  const record = await candidate(route.candidateId);
  if (!record) notFound();
  const data = record.data;
  const comparison = record.project ? compareCandidate(data, record.project) : [];
  const monthlyDefault = data.listing.actual_monthly_cold_rent ?? data.listing.target_monthly_cold_rent;
  const expectedRent = monthlyDefault ? new Prisma.Decimal(monthlyDefault).times(12).toFixed(2) : "";
  return <>
    <PageTitle title={"Vorprüfung · " + data.listing.city} description={"ImmoRadar-Kandidat · Version " + record.version + " · Vorprüfung, keine Finanzierungszusage."} />
    {query.uebernommen && <p role="status" className="rounded-xl bg-primary-soft p-3 text-sm">Kaufprojekt wurde einmalig angelegt. Ergänze dort die Szenarien und Darlehen.</p>}
    {query.fehler && <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm">Die Aktion ist fehlgeschlagen. Prüfe die Pflichtangaben und versuche es erneut.</p>}
    <Section title="Inserat und Annahmen">
      <dl className="grid gap-3 sm:grid-cols-2">{[
        ["Quelle", data.listing.source ?? "Unbekannt"], ["Inserat", data.listing.url ?? "Unbekannt"],
        ["Ort", data.listing.city + " · " + data.listing.state], ["Kaufpreis", euro(data.listing.price)],
        ["Wohnfläche", data.listing.area_sqm + " m²"], ["Wohneinheiten", data.listing.unit_count?.toString() ?? "Unbekannt"],
        ["Baujahr", data.listing.year_built?.toString() ?? "Unbekannt"], ["Erbbaurecht", data.listing.is_leasehold == null ? "Unbekannt" : data.listing.is_leasehold ? "Ja" : "Nein"],
        ["Sanierung", data.renovation.amount == null ? "Unbekannt" : euro(data.renovation.amount) + " · " + data.renovation.kind],
      ].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="font-medium break-words">{value}</dd></div>)}</dl>
      <h3 className="mt-5 font-semibold">Rechenannahmen</h3>
      <dl className="mt-2 grid gap-2 sm:grid-cols-2">{Object.entries(data.assumptions).filter(([key]) => key !== "origins").map(([key, value]) =>
        <div key={key}><dt className="text-xs text-muted-foreground">{key}</dt><dd className="text-sm">{typeof value === "object" ? JSON.stringify(value) : String(value)}</dd></div>)}
      </dl>
      <h3 className="mt-5 font-semibold">Originalbelege</h3>
      <dl className="mt-2 grid gap-2">{Object.entries(data.listing.quotes).map(([field, quote]) => <div key={field}><dt className="text-xs text-muted-foreground">{field}</dt><dd className="text-sm">{quote}</dd></div>)}</dl>
    </Section>
    <Section title="Ergebnisse der Vorprüfung">
      <div className="grid gap-4 md:grid-cols-2">{(["actual_rent", "target_rent"] as const).map((rent) => {
        const result = data.results[rent];
        const judgment = data.verdicts[rent];
        return <article key={rent} className="rounded-xl border border-border p-4"><h3 className="font-semibold">{labels[rent]}</h3>
          {result ? <div className="mt-2 grid grid-cols-2 gap-3">{(["normal", "stress"] as const).map((stress) => <div key={stress}>
            <p className="font-medium">{stress === "normal" ? "Normalzins" : "Stresszins"}</p>
            <p>Darlehen: {euro(result[stress].loan)}</p><p>Kapitaldienst: {euro(result[stress].monthly_debt_service)} / Monat</p>
            <p>Cashflow: {euro(result[stress].monthly_cashflow)} / Monat</p><p>Cashflowneutraler Höchstpreis: {euro(result[stress].maximum_cashflow_neutral_price)}</p>
            <p>Selbsttragend: {judgment?.[stress].self_supporting == null ? "Unbekannt" : judgment[stress].self_supporting ? "Ja" : "Nein"}</p>
            <p>Mit Bestand tragbar: {judgment?.[stress].supported_by_portfolio == null ? "Unbekannt" : judgment[stress].supported_by_portfolio ? "Ja" : "Nein"}</p>
          </div>)}</div> : <p className="mt-2">Wirtschaftlichkeit oder Urteil unvollständig bewertbar.</p>}</article>;
      })}</div>
    </Section>
    {comparison.length > 0 && <Section title="Gegenprüfung nach Übernahme">
      <p className="mb-3 text-sm text-muted-foreground">Neu berechnet mit der bestehenden acquisitionScenario-Logik des Basisszenarios. Werte werden nicht überschrieben; Abweichungen über 1,00 € pro Monat sind markiert.</p>
      <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr>{["Miete", "Zinsfall", "ImmoRadar / Monat", "Verwaltung / Monat", "Abweichung", "Prüfung"].map((x) => <th key={x} className="p-2">{x}</th>)}</tr></thead>
        <tbody>{comparison.map((row) => <tr key={row.rent + row.stress} className="border-t border-border"><td className="p-2">{labels[row.rent]}</td><td>{row.stress === "normal" ? "Normal" : "Stress"}</td>
          <td>{euro(row.source)}</td><td>{euro(row.management)}</td><td>{euro(row.difference)}</td>
          <td>{row.exceedsTolerance ? <strong className="text-danger">Abweichung über 1,00 €</strong> : "Innerhalb 1,00 €"}</td></tr>)}</tbody>
      </table></div>
    </Section>}
    <Section title="Offene Punkte"><ul className="list-disc space-y-1 pl-5">{data.open_points.length ? data.open_points.map((point, index) => <li key={index}>{point}</li>) : <li>Keine offenen Punkte gemeldet.</li>}</ul></Section>
    {record.project ? <Section title="Kaufprojekt"><Link className="font-semibold text-primary underline" href={"/ankauf/" + record.project.id}>{record.project.name} öffnen</Link>
      {!comparison.length && <p className="mt-2 text-sm text-muted-foreground">Für die Gegenprüfung zuerst ein Basis-Szenario mit Darlehen im Kaufprojekt erfassen.</p>}</Section> : session.user.role === "ADMIN" && <Section title="Als Kaufprojekt übernehmen">
      <p className="mb-3 text-sm text-muted-foreground">Bitte ergänze die Pflichtangaben, die im Inserat fehlen. Der gewählte Jahresmietwert ist eine Eingabe und wird im Kandidaten nicht verändert.</p>
      <form action={takeoverCandidateAction} className="grid max-w-2xl gap-3 sm:grid-cols-2">
        <input type="hidden" name="candidateId" value={data.candidate_id} />
        <label className="grid gap-1 text-sm">Projektname<input name="name" required maxLength={120} defaultValue={"ImmoRadar · " + data.listing.city} className="rounded border border-border p-2" /></label>
        <label className="grid gap-1 text-sm">Straße<input name="street" required maxLength={120} className="rounded border border-border p-2" /></label>
        <label className="grid gap-1 text-sm">Hausnummer<input name="houseNumber" required maxLength={20} className="rounded border border-border p-2" /></label>
        <label className="grid gap-1 text-sm">Postleitzahl<input name="postalCode" required inputMode="numeric" pattern="[0-9]{5}" className="rounded border border-border p-2" /></label>
        <label className="grid gap-1 text-sm">Objektart<select name="type" required defaultValue="MULTI_FAMILY" className="rounded border border-border p-2">{Object.values(PropertyType).map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
        <label className="grid gap-1 text-sm">Jahresnettokaltmiete für die Ankaufskalkulation<input name="expectedAnnualRent" required defaultValue={expectedRent} inputMode="decimal" className="rounded border border-border p-2" /></label>
        <button className="w-fit rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground sm:col-span-2">Pflichtangaben prüfen und Kaufprojekt anlegen</button>
      </form>
    </Section>}
    <Link href="/ankauf/kandidaten" className="text-sm text-primary underline">Zur Kandidatenliste</Link>
  </>;
}
