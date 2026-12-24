import { Prisma } from "@/generated/prisma/client";
import { getDb } from "@/lib/db";
import { classify, collect, eur } from "@/modules/valuation/finance";
import { market, iso } from "@/modules/valuation/market";
import { points } from "@/modules/valuation/report";
import { provider } from "@/modules/ai/provider";
import { categories } from "@/modules/finance/presentation";
import { saveValuation, queueValue } from "@/app/(stammdaten)/valuation-actions";
import { Section } from "./stammdaten/views";
import { MasterForm, type Field } from "./stammdaten/form";
import { Analysis } from "./valuation-analysis";

const manual = (on: string, amount = "", source = ""): Field[] => [
  { name: "on", type: "date", label: "Bewertungsstichtag", value: on, required: true },
  { name: "amount", type: "decimal", label: "Immobilienwert (€)", value: amount, required: true },
  { name: "source", label: "Quelle / Begründung", value: source, required: true, maxLength: 160 },
];
function Metrics({ rows }: { rows: Record<string, string> }) {
  return (
    <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2 xl:grid-cols-3">
      {Object.entries(rows).map(([k, v]) => (
        <div key={k} className="min-w-0 border-b border-border py-2">
          <dt className="text-sm text-muted-foreground">{k}</dt>
          <dd className="break-words font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}
export async function Valuation({
  id,
  edit = false,
  message,
}: {
  id: string | null;
  edit?: boolean;
  message?: unknown;
}) {
  const { all, warning } = await market();
  const { properties, items, summary, date } = await collect(getDb(), id, all);
  if (!items.length) return null;
  const p = properties[0],
    item = items[0],
    ai = !!provider(),
    xy = points(item.history);
  const action = saveValuation.bind(null, p.id);
  return (
    <div id="wert">
      <Section title={id ? "Wertentwicklung" : "Immobilienportfolio"}>
        <p className="text-sm text-muted-foreground">Stand {date} · Unverbindliche Immobilienwertschätzung</p>
        {warning && <p className="text-sm">{warning}</p>}
        {typeof message === "string" && <p role="status">{message.slice(0, 160)}</p>}
        <Metrics rows={id ? item.rows : summary} />
        <details>
          <summary className="cursor-pointer py-3 font-medium">Datenqualität und Vollständigkeit</summary>
          {items.map((i, n) => (
            <p key={properties[n].id}>
              <b>{i.name}</b> · {i.issues.join(" · ") || "Keine Prüfhinweise"}
            </p>
          ))}
        </details>
        {id && (
          <>
            <p className="text-sm">
              Bereinigter Wertzuwachs ist eine rechnerische Kennzahl und kein realisierter oder steuerlicher Gewinn. Die
              Jahressollmiete berücksichtigt vertragliche Beträge unabhängig vom Zahlungseingang.
            </p>
            {xy.length > 0 && (
              <figure>
                <svg
                  className="w-full max-w-3xl text-primary"
                  viewBox="0 0 500 118"
                  role="img"
                  aria-label="Historischer Immobilienwert in Euro"
                >
                  <polyline stroke="currentColor" fill="none" strokeWidth="2" points={xy.join(" ")} />
                  {xy.map(([x, y], i) => (
                    <circle key={item.history[i].id} cx={x} cy={y} r={3} fill="currentColor">
                      <title>
                        {item.history[i].date} · {eur(new Prisma.Decimal(item.history[i].amount))}
                      </title>
                    </circle>
                  ))}
                </svg>
                <figcaption className="flex flex-wrap justify-between text-sm">
                  {[...new Set([item.history[0], item.history.at(-1)!])].map((v) => (
                    <span key={v.id}>
                      {v.date} · {eur(new Prisma.Decimal(v.amount))}
                    </span>
                  ))}
                </figcaption>
              </figure>
            )}
            {item.issues.includes("Historische Indexdaten fehlen") && (
              <strong>Historische Indexdaten fehlen. Angezeigt wird der letzte gültige Stand.</strong>
            )}
            {edit && (
              <>
                <MasterForm action={action} hidden={{ kind: "refresh" }} submit="Bewertung aktualisieren" />
                <details>
                  <summary className="cursor-pointer py-3">Manuelle Bewertung erfassen</summary>
                  <MasterForm
                    action={action}
                    hidden={{ kind: "manual" }}
                    fields={manual(date)}
                    submit="Bewertung bestätigen"
                  />
                </details>
                <details>
                  <summary className="cursor-pointer py-3">Kaufnebenkosten und Gebäudedaten</summary>
                  <MasterForm
                    action={action}
                    hidden={{ kind: "details", version: String(p.version) }}
                    fields={[
                      {
                        name: "none",
                        type: "checkboxes",
                        label: "Fehlende Ausgaben",
                        options: [{ value: "on", label: "Keine Investitionen angefallen" }],
                        checkedValues: p.noInvestmentsConfirmed ? ["on"] : [],
                      },
                      {
                        name: "purchaseYear",
                        label: "Kaufjahr bei unbekanntem Kaufdatum",
                        type: "integer",
                        value: p.purchaseYear?.toString(),
                      },
                      {
                        name: "fees",
                        label: "Kaufnebenkosten (€)",
                        type: "decimal",
                        value: p.purchaseFees?.toFixed(2),
                      },
                      { name: "condition", label: "Gebäudezustand", value: p.buildingCondition ?? "" },
                      { name: "heating", label: "Heizungsart", value: p.heatingType ?? "" },
                    ]}
                  />
                </details>
              </>
            )}
            <details>
              <summary className="cursor-pointer py-3">Bewertungshistorie ({p.valuations.length})</summary>
              {p.valuations.toReversed().map((v) => (
                <div className="border-t py-3" key={v.id}>
                  {iso(v.on)} · {eur(v.amount)} · {v.manual ? "Manuell" : "Index"} · {v.source} ·{" "}
                  {v.retired
                    ? { INVALID: "Ungültig", WITHDRAWN: "Zurückgenommen", REPLACED: "Ersetzt" }[v.retired]
                    : "Gültig"}
                  {edit && v.manual && !v.retired && (
                    <details>
                      <summary className="cursor-pointer py-2">Korrigieren oder zurücknehmen</summary>
                      <MasterForm
                        action={action}
                        hidden={{ kind: "manual", id: v.id }}
                        fields={manual(iso(v.on), v.amount.toFixed(2), v.source)}
                        submit="Korrektur bestätigen"
                      />
                      <MasterForm
                        action={action}
                        hidden={{ kind: "withdraw", id: v.id, confirm: "on" }}
                        confirmation="Bewertung zurücknehmen und abhängige Werte neu berechnen?"
                        submit="Zurücknehmen"
                      />
                    </details>
                  )}
                </div>
              ))}
            </details>
            <details>
              <summary className="cursor-pointer py-3">Investitionsanteile prüfen ({p.expenses.length})</summary>
              {p.expenses.map((e) => {
                const c = classify(e);
                return (
                  <details key={e.id} className="border-t py-2">
                    <summary className="cursor-pointer">
                      {iso(e.paidOn)} · {categories[e.category]} · {e.description} · {eur(e.amount)} ·{" "}
                      {c.amount ? eur(c.amount) + " investiv" : "Prüfung offen"}
                    </summary>
                    <p>
                      {c.origin} · {c.rule} · {c.confirmed ? "Bestätigt" : c.amount ? "Regelbasiert" : "Unbestätigt"}
                    </p>
                    {edit && (
                      <>
                        {ai && <Analysis classification id={e.id} />}
                        <MasterForm
                          action={action}
                          hidden={{ kind: "expense", id: e.id, previous: e.decisions[0]?.id ?? "" }}
                          fields={[
                            {
                              name: "amount",
                              label: "Investitionsanteil (€)",
                              type: "decimal",
                              value: (c.amount ?? e.decisions[0]?.proposed)?.toFixed(2),
                              hint: "Für gemischte Rechnungen den geprüften Teilbetrag eingeben. Leer lassen, um die Prüfung zu öffnen.",
                            },
                            {
                              name: "review",
                              type: "checkboxes",
                              label: "Prüfstatus",
                              options: [{ value: "on", label: "Als ungeklärten Vorschlag vormerken" }],
                            },
                            { name: "rule", label: "Herkunft / Begründung", required: true, maxLength: 120 },
                          ]}
                          submit="Entscheidung speichern"
                        />
                      </>
                    )}
                    {e.decisions.map((d) => (
                      <p key={d.id}>
                        {iso(d.createdAt)} · {d.rule} ·{" "}
                        {d.amount ? eur(d.amount) : d.proposed ? "Vorschlag " + eur(d.proposed) : "Offen"}
                      </p>
                    ))}
                  </details>
                );
              })}
            </details>
          </>
        )}
        <MasterForm
          action={queueValue.bind(null, id)}
          hidden={{ job: crypto.randomUUID() }}
          submit="Bewertungsbericht erstellen"
        >
          {ai && <Analysis id={id} />}
        </MasterForm>
      </Section>
    </div>
  );
}
