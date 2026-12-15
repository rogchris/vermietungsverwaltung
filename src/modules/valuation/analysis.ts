import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AI } from "@/modules/ai/provider";
import type { collect } from "./finance";
import { MasterDataError } from "@/modules/stammdaten/mutations";
type Data = Awaited<ReturnType<typeof collect>>;
export const analysisSchema = z.strictObject({
  zusammenfassung: z.string().min(1).max(1400),
  hinweise: z.array(z.string().max(400)).max(6),
});
export function sanitized(data: Data) {
  const metrics = data.properties.length === 1 ? data.items[0].rows : data.summary;
  return Object.fromEntries(
    Object.entries(metrics)
      .filter(([k]) =>
        [
          "Wertentwicklung",
          "CAGR",
          "Bruttorendite Marktwert",
          "Bruttorendite Kaufpreis",
          "Datenqualität",
          "Abdeckung",
          "Bewertung",
        ].includes(k),
      )
      .map(([k, v]) => [k, v.includes("€") ? v.split(" / ").at(-1) : v])
      .filter(([, v]) => !v?.includes("€")),
  );
}
export function interpret(ai: AI, data: Data) {
  return ai.generate(
    "Erkläre ausschließlich diese aggregierten Kennzahlen auf Deutsch. Beschreibe Entwicklung, Datenlücken, Auffälligkeiten und Verbesserungsmöglichkeiten. Keine neuen Werte, Schätzungen oder Berechnungen. Nur JSON mit zusammenfassung (Text) und hinweise (maximal 6 kurze Texte). " +
      JSON.stringify({ ...sanitized(data), Prüfhinweise: data.items.reduce((a, i) => a + i.issues.length, 0) }),
    analysisSchema,
    "json",
  );
}
export function sign(text: string, actor: string, id: string | null, data: Data) {
  return createHmac("sha256", process.env.BETTER_AUTH_SECRET!)
    .update(
      JSON.stringify([
        "valuation-v1",
        actor,
        id,
        data.date,
        sanitized(data),
        data.items.map((i) => [i.rows, i.issues, i.history]),
        text,
      ]),
    )
    .digest("hex");
}
export function approved(token: string | undefined, actor: string, id: string | null, data: Data) {
  if (!token) return null;
  const text = token.slice(64);
  if (
    !text ||
    token.length > 6000 ||
    !/^[a-f0-9]{64}/.test(token) ||
    !timingSafeEqual(Buffer.from(sign(text, actor, id, data)), Buffer.from(token.slice(0, 64)))
  )
    throw new MasterDataError("Analyse oder Daten geändert. Bitte neu prüfen.");
  return text;
}
