"use client";
import { useState, useTransition } from "react";
import { analyze } from "@/app/(stammdaten)/valuation-actions";
export function Analysis({ id, classification = false }: { id: string | null; classification?: boolean }) {
  const [pending, start] = useTransition();
  const [preview, set] = useState<{ text: string; token: string } | null>();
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
              set(null);
            }
          })
        }
      >
        {pending ? "Analyse läuft …" : classification ? "KI-Klassifizierung vorschlagen" : "KI-Analyse erstellen"}
      </button>
      {preview === null && <p role="status">KI derzeit nicht verfügbar. Bitte später erneut versuchen.</p>}
      {preview && (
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
