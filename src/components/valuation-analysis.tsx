"use client";
import { useState, useTransition } from "react";
import { analyze, type AnalysisResult } from "@/app/(stammdaten)/valuation-actions";
const diagnosis: Record<Exclude<AnalysisResult["status"], "ok">, string> = {
  disabled: "KI ist deaktiviert oder die Serverkonfiguration ist ungültig.",
  forbidden: "Für diese KI-Klassifizierung fehlt die Berechtigung.",
  cooldown: "Das Portal begrenzt KI-Anfragen. Bitte warte 15 Sekunden.",
  "missing-data": "Für diese Auswahl sind keine Daten zur Analyse verfügbar.",
  timeout: "Die KI-Anfrage hat das Zeitlimit überschritten.",
  limited: "Der KI-Anbieter hat das Anfragelimit erreicht.",
  "input-limit": "Die Eingabe überschreitet die zulässige Länge.",
  "output-limit": "Die KI-Antwort wurde am Ausgabelimit abgeschnitten.",
  unauthorized: "Der KI-Anbieter hat den Zugriff verweigert. Prüfe Token und Modellfreigabe.",
  rejected: "Der KI-Anbieter hat die Anfrage abgelehnt. Prüfe Modell und API-Konfiguration.",
  "provider-error": "Beim KI-Anbieter ist ein Serverfehler aufgetreten.",
  invalid: "Die KI-Antwort entspricht nicht dem erwarteten Format.",
  unavailable: "Der KI-Anbieter ist aus der App nicht erreichbar.",
  internal: "Die Analyse konnte wegen eines Anwendungs- oder Verbindungsfehlers nicht abgeschlossen werden.",
};

export function Analysis({ id, classification = false }: { id: string | null; classification?: boolean }) {
  const [pending, start] = useTransition();
  const [preview, set] = useState<AnalysisResult>();
  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={pending}
        className="min-h-11 underline"
        onClick={() =>
          start(async () => {
            set(undefined);
            try {
              set(await analyze(id, classification));
            } catch {
              set({ status: "internal" });
            }
          })
        }
      >
        {pending ? "Analyse läuft …" : classification ? "KI-Klassifizierung vorschlagen" : "KI-Analyse erstellen"}
      </button>
      {preview && preview.status !== "ok" && <p role="status">{diagnosis[preview.status]}</p>}
      {preview?.assessment && (
        <section aria-label="Datenprüfung" className="space-y-2">
          <strong>Datenprüfung</strong>
          {preview.assessment.map(({ name, notes, metrics }, index) => (
            <div key={index}>
              <p>{name}</p>
              {metrics.length > 0 && <dl className="my-2 grid gap-1">{metrics.map(({ label, value }) => (
                <div key={label} className="flex flex-wrap justify-between gap-x-3"><dt>{label}</dt><dd>{value}</dd></div>
              ))}</dl>}
              {notes.length ? (
                <ul className="list-disc space-y-1 pl-5">
                  {notes.map((note) => <li key={note}>{note}</li>)}
                </ul>
              ) : <p>Keine offenen Prüfhinweise.</p>}
            </div>
          ))}
        </section>
      )}
      {preview?.status === "ok" && (
        <div className="grid gap-3">
          <strong>KI-Vorschlag · bitte prüfen</strong>
          <p className="whitespace-pre-wrap break-words">{preview.text}</p>
          {!classification && (
            <label>
              <input type="checkbox" name="approval" value={preview.token} /> Diese geprüfte KI-Analyse für das PDF
              freigeben
            </label>
          )}
        </div>
      )}
    </div>
  );
}
