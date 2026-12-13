import Link from "next/link";
import { FinanceTable, amountCell, cell } from "@/components/finance/tabs";
import { euro } from "@/components/finance/overview";
import { Section } from "@/components/stammdaten/views";
import { sumAmounts } from "@/modules/finance/calculation";
import { displayDate } from "@/modules/stammdaten/presentation";
import type { loadSettlementReview } from "@/modules/settlement/loader";
import type { Draft } from "@/modules/settlement/calculation";

export function SettlementReview({ review, draft, propertyId }: {
  review: Awaited<ReturnType<typeof loadSettlementReview>>;
  draft: Draft;
  propertyId: string;
}) {
  const { costs, hasPrior, missingDocuments, input } = review;
  const { year } = draft;
  const heatingRows = input.expenses.filter((row) => row.costType === "HEATING");
  const meteredRows = Object.values(input.heating).map((amount) => ({ amount }));
  const heatingExpenses = sumAmounts(heatingRows);
  const metered = sumAmounts(meteredRows);
  const difference = draft.heatingDifference ?? heatingExpenses.minus(metered);

  return <Section title="Abrechnung prüfen">
    <h3 className="font-semibold">Vorjahresvergleich der Betriebskosten</h3>
    <p className="text-sm text-muted-foreground">Verglichen werden die aktuell erfassten Ausgaben nach Zahlungsdatum, je Kostenart zusammengefasst.</p>
    {!hasPrior && <p className="text-sm text-muted-foreground">Für {year - 1} sind keine Betriebskosten erfasst.</p>}
    {costs.length > 0 && <FinanceTable compact label="Betriebskosten im Vorjahresvergleich" columns={[
      { label: "Kostenart" }, { label: String(year - 1), numeric: true },
      { label: String(year), numeric: true }, { label: "Differenz", numeric: true },
    ]}>
      {costs.map(({ label, current, previous, difference }) => <tr key={label} className="border-b border-border last:border-b-0">
        <td className={cell}>{label}
          {current === null && <span className="block text-xs text-warning">In {year} fehlt ein Eintrag.</span>}
        </td>
        <td className={amountCell}>{previous === null ? "–" : euro(previous)}</td>
        <td className={amountCell}>{current === null ? "–" : euro(current)}</td>
        <td className={amountCell}>{difference === null ? "–" : (difference.gt(0) ? "+" : "") + euro(difference)}</td>
      </tr>)}
    </FinanceTable>}

    <h3 className="font-semibold">Fehlende Belege</h3>
    {missingDocuments.length ? <>
      <p className="text-sm text-warning">Für {missingDocuments.length} {missingDocuments.length === 1 ? "Ausgabe fehlt" : "Ausgaben fehlen"} verknüpfte Belege.</p>
      <FinanceTable compact label="Betriebskosten ohne Beleg" columns={[
        { label: "Ausgabe" }, { label: "Bezahlt am" }, { label: "Betrag", numeric: true },
      ]}>
        {missingDocuments.map((row) => <tr key={row.id} className="border-b border-border last:border-b-0">
          <td className={cell + " break-words"}>{row.description}</td>
          <td className={cell + " whitespace-nowrap"}>{displayDate(row.paidOn)}</td>
          <td className={amountCell}>{euro(row.amount)}</td>
        </tr>)}
      </FinanceTable>
      <Link href={`/dokumente?objekt=${propertyId}`} className="justify-self-start text-sm text-primary underline">Dokumente zur Immobilie öffnen</Link>
    </> : <p className="text-sm text-muted-foreground">{input.expenses.length ? "Alle erfassten Betriebskosten haben einen verknüpften Beleg." : "Für dieses Jahr sind keine Betriebskosten erfasst."}</p>}

    <h3 className="font-semibold">Heizkostenabgleich</h3>
    {!heatingRows.length && !meteredRows.length ? <p className="text-sm text-muted-foreground">Für dieses Jahr sind keine Heizkostenbeträge erfasst.</p> :
      <dl className="grid gap-3 rounded-xl bg-surface p-4 text-sm sm:grid-cols-3">
        <div><dt>Gebuchte Heizkostenausgaben</dt><dd className="font-semibold">{euro(heatingExpenses)}</dd></div>
        <div><dt>Heizkosten laut Messdienst</dt><dd className="font-semibold">{euro(metered)}</dd></div>
        <div><dt>Differenz (Ausgaben minus Messdienst)</dt><dd className={difference.isZero() ? "font-semibold" : "font-semibold text-warning"}>{euro(difference)}</dd></div>
      </dl>}
  </Section>;
}
