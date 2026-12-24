import Link from "next/link";
import { requireAccess } from "@/modules/authentication/access";
import { importCandidateIds } from "@/modules/portfolio-transfer/candidate-service";
import { PageTitle, Section } from "@/components/stammdaten/views";
import { importCandidateAction } from "../actions";

export default async function CandidatesPage({ searchParams }: { searchParams: Promise<{ fehler?: string }> }) {
  const [session, params] = await Promise.all([requireAccess(), searchParams]);
  const rows = await importCandidateIds();
  return <>
    <PageTitle title="ImmoRadar-Kandidaten" description="Importierte Vorprüfungen bleiben als unveränderte Versionen nachvollziehbar." />
    {session.user.role === "ADMIN" && <Section title="Kandidaten-Datei importieren">
      <form action={importCandidateAction} className="grid max-w-xl gap-3">
        <label className="grid gap-1 text-sm font-medium">purchase-candidate JSON-Datei
          <input required type="file" name="candidate" accept="application/json,.json" className="rounded border border-border p-2" />
        </label>
        <button className="w-fit rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Datei prüfen und speichern</button>
      </form>
      {params.fehler && <p role="alert" className="mt-3 text-sm text-danger">Der Import ist fehlgeschlagen. Prüfe Dateigröße, Formatversion und Pflichtfelder.</p>}
    </Section>}
    <Section title="Gespeicherte Vorprüfungen">
      {rows.length ? <ul className="divide-y divide-border">{rows.map((row) => {
        const data = row.payload as { listing?: { city?: string; price?: string }; candidate_id?: string };
        return <li key={row.candidateId} className="py-3"><Link className="font-semibold text-primary underline" href={"/ankauf/kandidaten/" + row.candidateId}>
          {data.listing?.city ?? "Unbekannter Ort"} · {data.listing?.price ?? "Preis offen"} €</Link>
          <p className="text-xs text-muted-foreground">Version {row.version}{row.projectId ? " · Kaufprojekt angelegt" : " · Vorprüfung"}</p>
        </li>;
      })}</ul> : <p className="text-sm text-muted-foreground">Noch keine Kandidaten importiert.</p>}
    </Section>
  </>;
}
