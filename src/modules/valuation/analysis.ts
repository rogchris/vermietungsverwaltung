import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { AI } from "@/modules/ai/provider";
import { holdingPeriod, type collect } from "./finance";
import { MasterDataError } from "@/modules/stammdaten/mutations";
type Data = Awaited<ReturnType<typeof collect>>;
export const analysisSchema = z.strictObject({
  zusammenfassung: z.string().min(1).max(1400),
  hinweise: z.array(z.string().max(400)).max(6),
});
export function sanitized(data: Data, isPortfolio = data.items.length !== 1) {
  const metrics = isPortfolio ? data.summary : (data.items[0]?.rows ?? {});
  return Object.fromEntries(
    Object.entries(metrics)
      .filter(([k]) =>
        [
          "Wertentwicklung",
          "CAGR",
          "Bruttorendite Marktwert",
          "Bruttorendite Kaufpreis",
          "Bruttorendite Kaufpreis · vorläufig",
          "Bruttorendite Marktwert · vorläufig",
          "Datenqualität",
          "Abdeckung",
          "Bewertung",
        ].includes(k),
      )
      .map(([k, v]) => [k, v.includes("€") ? v.split(" / ").at(-1) : v])
      .filter(([, v]) => !v?.includes("€")),
  );
}
type Unit = Pick<Data["properties"][number]["units"][number], "status" | "features" | "leases">;
export function rentalContext(units: Unit[], day: Date) {
  const relevant = units.filter((u) => u.status !== "ARCHIVED");
  let selfUsed = 0;
  let missingContract = 0;
  let missingRent = 0;
  let unknownUse = 0;
  for (const unit of relevant) {
    const active = unit.leases.find((lease) => lease.startsOn <= day && (!lease.endsOn || lease.endsOn >= day));
    if (active) {
      if (!active.terms.some((term) => term.effectiveFrom <= day)) missingRent++;
    } else if (unit.status === "UNRENTABLE" && /^selbst genutzt(?:[.!;\s]|$)/iu.test(unit.features.trim())) {
      selfUsed++;
    } else if (unit.status === "RENTED") {
      missingContract++;
    } else if (unit.status !== "VACANT") {
      unknownUse++;
    }
  }
  return { units: relevant.length, selfUsed, missingContract, missingRent, unknownUse };
}

export function analysisContext(data: Data, isPortfolio = data.items.length !== 1) {
  const day = new Date(data.date + "T00:00:00Z");
  const contexts = data.items.map((item, index) => {
    const p = data.properties[index];
    const usage = rentalContext(p.units, day);
    const selfOnly = usage.units > 0 && usage.selfUsed === usage.units;
    const inputGaps = [
      !usage.units && "Keine aktiven Einheiten erfasst",
      usage.missingContract > 0 && "Für als vermietet markierte Einheiten fehlt am Auswertungsstichtag ein aktiver Vertrag",
      usage.missingRent > 0 && "Aktiven Verträgen fehlt die am Auswertungsstichtag gültige Nettokaltmietkondition",
      usage.unknownUse > 0 && "Nutzung einzelner Einheiten ist für die Mietauswertung nicht eindeutig",
    ].filter((reason): reason is string => typeof reason === "string");
    if (item.rent == null && !selfOnly && !inputGaps.length) inputGaps.push("Aktuelle Jahresnettokaltmiete nicht berechenbar");
    const reasons = (denominator: typeof item.price, label: string) => {
      if (selfOnly) return ["Nicht anwendbar bei vollständiger Eigennutzung"];
      return [
        ...inputGaps,
        ...(denominator == null ? [label + " fehlt"] : denominator.lte(0) ? [label + " ist nicht positiv"] : []),
      ];
    };
    const valuationDay = item.history.at(-1)?.date;
    const holding = valuationDay ? holdingPeriod(new Date(valuationDay + "T00:00:00Z"), p.purchaseDate, p.purchaseYear) : null;
    return {
      Eigennutzung: selfOnly ? "vollständig" : usage.selfUsed > 0 ? "teilweise" : "nicht nachgewiesen",
      Zeitraum: valuationDay ? {
        Erwerbsbasis: p.purchaseDate?.toISOString().slice(0, 10) ?? p.purchaseYear ?? null,
        Bewertungsstichtag: valuationDay,
        HaltedauerTage: holding?.days ?? null,
        HaltedauerGeschaetzt: holding?.approximate ?? false,
      } : null,
      RenditeKaufpreis: reasons(item.price, "Kaufpreis"),
      RenditeMarktwert: reasons(item.value, "Gültige Immobilienbewertung"),
    };
  });
  const countReasons = (key: "RenditeKaufpreis" | "RenditeMarktwert") =>
    contexts.reduce<Record<string, number>>((summary, item) => {
      for (const reason of item[key]) summary[reason] = (summary[reason] ?? 0) + 1;
      return summary;
    }, {});
  const metrics = sanitized(data, isPortfolio);
  return {
    ...metrics,
    Auswertungsstichtag: data.date,
    ...(isPortfolio
      ? {
          VollstaendigSelbstgenutzteObjekte: contexts.filter((x) => x.Eigennutzung === "vollständig").length,
          TeilweiseSelbstgenutzteObjekte: contexts.filter((x) => x.Eigennutzung === "teilweise").length,
          RenditeKaufpreisHindernisseNachAnzahl: countReasons("RenditeKaufpreis"),
          RenditeMarktwertHindernisseNachAnzahl: countReasons("RenditeMarktwert"),
        }
      : contexts[0]),
    Prüfhinweise: data.items.reduce((a, i) => a + i.issues.length, 0),
  };
}

export function assessmentNotes(data: Data) {
  return data.items.map((item, index) => {
    const context = analysisContext({ ...data, items: [item], properties: [data.properties[index]] }, false);
    const selfUsed = context.Eigennutzung === "vollständig";
    const notes = item.issues.filter((issue) =>
      !["Mietangaben unvollständig", "Miethistorie unvollständig"].includes(issue) || !selfUsed,
    );
    for (const [label, reasons] of [
      ["Bestätigte Bruttorendite auf Kaufpreis", context.RenditeKaufpreis],
      ["Bestätigte Bruttorendite auf Marktwert", context.RenditeMarktwert],
    ] as const) {
      if (Array.isArray(reasons) && reasons.length) notes.push(label + " · " + reasons.join(" · "));
    }
    const metrics = [
      "Wertentwicklung",
      "CAGR",
      "Jahresnettokaltmiete · vorläufig",
      "Bruttorendite Kaufpreis · vorläufig",
      "Bruttorendite Marktwert · vorläufig",
    ].flatMap((label) => {
      const value = item.rows[label];
      return value && value !== "Nicht berechenbar" ? [{ label, value }] : [];
    });
    return { name: item.name, notes, metrics };
  });
}

export function interpret(ai: AI, data: Data, isPortfolio = data.items.length !== 1) {
  return ai.generate(
    "Erkläre die Kennzahlen auf Deutsch. Vorläufige Renditen stammen aus Entwurfsmieten. Gründe für fehlende bestätigte Renditen ändern daran nichts. Rate keine Ursachen. Bei Eigennutzung entfällt Mietrendite. Kaufpreisrendite braucht keinen Marktwert. Aktuell gilt für den Bewertungsstichtag. CAGR ist annualisiert. Portfolio-Hindernisse betreffen einzelne Objekte. Antworte mit JSON: zusammenfassung in höchstens 3 kurzen Sätzen und hinweise mit höchstens 2 konkreten Stichpunkten. "  +
      JSON.stringify(analysisContext(data, isPortfolio)),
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
        analysisContext(data, id === null),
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
