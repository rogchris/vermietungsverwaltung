import { portfolioBankRows, renderPortfolioBankRows, type PortfolioBankRow } from "./bank-overview";
import { Prisma } from "@/generated/prisma/client";
import { collect, eur } from "./finance";
import { approved } from "./analysis";
import { market } from "./market";
import { MasterDataError } from "@/modules/stammdaten/mutations";

export async function freeze(tx: Prisma.TransactionClient, id: string | null, actor: string, token?: string) {
  const { all, warning } = await market(false, undefined, tx);
  const data = await collect(tx, id, all);
  if (id && !data.items.length) throw new MasterDataError("Immobilie nicht gefunden.");
  return JSON.parse(
    JSON.stringify({
      version: 1,
      scope: id ? "Immobilie" : "Portfolio",
      ...data,
      bankOverview: id === null ? portfolioBankRows(data) : undefined,
      warning,
      analysis: approved(token, actor, id, data),
    }),
  ) as Prisma.InputJsonObject;
}
type History = Awaited<ReturnType<typeof collect>>["items"][number]["history"];
export function points(history: History) {
  const values = history.map((v) => Number(v.amount));
  const low = Math.min(...values),
    range = Math.max(...values) - low;
  const first = Date.parse(history[0]?.date),
    span = Date.parse(history.at(-1)?.date ?? "") - first;
  return history.map((h, i) => [
    12 + (span ? (476 * (Date.parse(h.date) - first)) / span : 238),
    range ? 104 - (90 * (values[i] - low)) / range : 58,
  ]);
}
const esc = (x: string) => x.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const table = (rows: Record<string, string>) =>
  "<table>" +
  Object.entries(rows)
    .map(([k, v]) => "<tr><th>" + esc(k) + "</th><td>" + esc(v) + "</td></tr>")
    .join("") +
  "</table>";
function plot(h: History) {
  const xy = points(h);
  return h.length
    ? '<svg viewBox="0 0 500 118" width="100%" aria-label="Wertentwicklung"><polyline stroke="#175768" fill="none" stroke-width="2" points="' +
        xy.join(" ") +
        '"/>' +
        xy.map(([x, y]) => '<circle r="3" fill="#175768" cx="' + x + '" cy="' + y + '"/>').join("") +
        "</svg>" +
        table(
          Object.fromEntries(
            h.map((v) => [v.date + " · " + v.method, eur(new Prisma.Decimal(v.amount)) + " · " + v.source]),
          ),
        )
    : "Keine gültige Bewertung.";
}
export function renderValuation(snapshot: Prisma.JsonValue, bank = "") {
  const s = snapshot as unknown as Awaited<ReturnType<typeof collect>> & {
    version: number;
    scope: string;
    analysis: string | null;
    warning: string;
    bankOverview?: PortfolioBankRow[];
  };
  if (s?.version !== 1) throw Error("Bewertungsformat");
  const portfolioAppendix = bank && s.scope === "Portfolio";
  const provisional = Object.keys(s.summary).some((key) => key.includes("vorläufig")) ||
    s.items.some((item) => Object.keys(item.rows).some((key) => key.startsWith("Bruttorendite") && key.includes("vorläufig")));
  const body = `<style>.vv{font:10pt/1.45 Arial;color:#153247;overflow-wrap:anywhere}.vv h1,.vv h2{color:#14394b;border-bottom:2px solid #197171;padding-bottom:6pt;break-after:avoid}.vv table{width:100%;border-collapse:collapse;table-layout:fixed;font:inherit}.vv th,.vv td{text-align:left;padding:4pt;border-bottom:1px solid #c7d4da}.vv th{width:44%;font-weight:500}.vv td{text-align:right;font-variant-numeric:tabular-nums}.vv tr,.vv svg{break-inside:avoid}.vv .next{break-before:page}.vv h1{font-size:22pt}.vv h2{font-size:14pt}.vv small{letter-spacing:.25pt}.vv svg{max-height:46mm}.vv th{color:#314957}.vv .key{font-size:17pt;font-weight:bold;color:#126557}.vv .context{break-inside:avoid;border-top:1px solid #197171;margin-top:14pt;padding-top:8pt}.vv small{color:#425968}.vv aside{border-left:3px solid #197171;padding:6pt;margin:10pt 0}</style>
<div class="vv"${portfolioAppendix ? ' id="bestandsbericht"' : ""} style="${bank ? "break-before:page" : ""}"><small>IMMOBILIENBEWERTUNG &nbsp; / &nbsp; ${s.scope} · Erstellt am ${s.date}</small><h1>${portfolioAppendix ? "Anlage · Bestandsbericht" : s.scope === "Portfolio" ? "Portfolioübersicht" : esc(s.items[0].name)}</h1>
<aside>Unverbindliche Immobilienwertschätzung. Kein Verkehrswertgutachten und keine bankseitige Beleihungswertermittlung. Indexentwicklung bildet individuelle Objektmerkmale nur eingeschränkt ab. Der bereinigte Wertzuwachs ist eine rechnerische Kennzahl und kein realisierter oder steuerlicher Gewinn.</aside>
${provisional ? "<aside><b>Vorläufige Entwurfsmieten.</b> Entsprechend gekennzeichnete Renditen und Jahresmieten können ungeprüfte Angaben aus Mietvertragsentwürfen enthalten. Sie belegen weder Vertragsmieten noch Zahlungseingänge.</aside>" : ""}
${portfolioAppendix && s.bankOverview?.length ? renderPortfolioBankRows(s.bankOverview, esc) : ""}
${esc(s.warning)}${s.scope === "Portfolio" ? table(s.summary) + (s.timeline?.length ? "<h2>Wertverlauf des bewerteten Bestands</h2>" + plot(s.timeline) : "") : ""}
${s.analysis ? "<h2>KI-Analyse · manuell freigegeben</h2><p style='white-space:pre-wrap'>" + esc(s.analysis) + "</p>" : ""}
${s.items.map((i) => `<div class="${s.scope === "Portfolio" ? "next" : ""}">${s.scope === "Portfolio" ? "<h2>" + esc(i.name) + "</h2>" : ""}<p>${esc(i.details)}</p><div class="key">${esc(i.rows.Marktwert)}</div><small>Marktwert · ${esc(i.rows.Stichtag)} · ${esc(i.rows.Bewertung)}</small><aside>Datenqualität · ${esc(i.issues.join(" · ") || "Keine Prüfhinweise")}</aside>${table(Object.fromEntries(Object.entries(i.rows).filter(([key]) => !["Marktwert", "Stichtag", "Bewertung"].includes(key))))}<h2>Wertentwicklung in Euro</h2>${plot(i.history)}<div class="context"><b>Berechnung und Einordnung</b><p>Die Wertentwicklung bezieht sich auf den ursprünglichen Kaufpreis. Die annualisierte Veränderung (CAGR) berücksichtigt die Haltedauer bis zum Bewertungsstichtag. Vom bereinigten Wertzuwachs sind Kaufnebenkosten und berücksichtigte Investitionen abgezogen.</p><p>Bei einer Indexfortschreibung wird der Basiswert mit dem Verhältnis von Zielindex zu Ausgangsindex multipliziert. Eine bestätigte manuelle Bewertung setzt eine neue Basis.</p><p>Die Jahressollmiete folgt den Verträgen, unabhängig vom Zahlungseingang. Renditen basieren auf der aktuellen Nettokaltmiete × 12.</p></div></div>`).join("")}</div>`;
  return bank
    ? bank.replace(/<\/html>\s*$/i, () => body + "</html>")
    : "<!doctype html><html lang='de'><meta charset='utf-8'><title>Immobilienbewertung</title>" + body + "</html>";
}
