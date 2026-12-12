import type { ReactNode } from "react";
import { CircleAlert, TriangleAlert } from "lucide-react";
import { MasterForm } from "@/components/stammdaten/form";
import { Section } from "@/components/stammdaten/views";
import { euro } from "@/components/finance/overview";
import type { MasterAction } from "@/modules/stammdaten/form-state";
import { keyLabel, type Draft } from "@/modules/settlement/calculation";
import type { Prisma } from "@/generated/prisma/client";

const cell = "px-3 py-2 align-top";
const amountCell = cell + " text-right tabular-nums whitespace-nowrap";

export function SettlementHints({ blockers, warnings, heatingDifference }: Pick<Draft, "blockers" | "warnings" | "heatingDifference">) {
  const items: { tone: "danger" | "warning"; text: ReactNode }[] = [
    ...blockers.map((text) => ({ tone: "danger" as const, text })),
    ...warnings.map((text) => ({ tone: "warning" as const, text })),
    ...(heatingDifference && !heatingDifference.isZero()
      ? [{ tone: "warning" as const, text: `Heizkosten: Ausgaben und Beträge laut Messdienst weichen um ${euro(heatingDifference)} voneinander ab.` }] : []),
  ];
  if (!items.length) return null;
  return <ul aria-label="Hinweise zur Abrechnung" className="grid gap-2">
    {items.map((item, index) => <li key={index} className={"flex items-start gap-3 rounded-2xl px-4 py-3 text-sm font-medium "
      + (item.tone === "danger" ? "bg-danger-soft text-danger" : "bg-warning-soft text-warning")}>
      {item.tone === "danger" ? <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
      <span className="min-w-0 break-words">{item.tone === "danger" ? "Offen: " : "Hinweis: "}{item.text}</span>
    </li>)}
  </ul>;
}

export function SettlementCosts({ draft }: { draft: Draft }) {
  if (!draft.costs.length) return <Section title={`Kosten ${draft.year}`}>
    <p className="text-sm text-muted-foreground">Für {draft.year} sind keine Betriebskosten erfasst.</p>
  </Section>;
  return <Section title={`Kosten ${draft.year}`}>
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-[20rem] text-sm">
        <caption className="sr-only">Umlagefähige Kosten {draft.year}</caption>
        <thead><tr className="border-b border-border text-left text-muted-foreground">
          <th scope="col" className={cell}>Kostenart</th><th scope="col" className={cell}>Schlüssel</th><th scope="col" className={cell + " text-right"}>Summe</th>
        </tr></thead>
        <tbody>{draft.costs.map((row, index) => <tr key={index} className="border-b border-border last:border-b-0">
          <td className={cell}>{row.label}</td><td className={cell}>{keyLabel(row.key)}</td><td className={amountCell}>{euro(row.total)}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <p className="text-sm text-muted-foreground">Beim Vermieter verbleiben (Leerstand, nicht abzurechnende Zeiträume, Rundung): <strong className="text-foreground">{euro(draft.landlordShare)}</strong></p>
  </Section>;
}

export function StatementCard({ statement, unitLabel, open, heating }: {
  statement: Draft["statements"][number]; unitLabel: string; open?: Prisma.Decimal;
  heating?: { action: MasterAction; hidden: Record<string, string>; value?: string };
}) {
  const result = statement.result;
  return <Section title={`${unitLabel} · ${statement.parties.join(", ") || "ohne Vertragspartei"}`}>
    <p className="text-sm text-muted-foreground">{statement.days} Tage im Abrechnungszeitraum</p>
    {statement.lines.length ? <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-[36rem] text-sm">
        <caption className="sr-only">Kostenanteile {unitLabel}</caption>
        <thead><tr className="border-b border-border text-left text-muted-foreground">
          <th scope="col" className={cell}>Kostenart</th><th scope="col" className={cell + " text-right"}>Gesamt</th>
          <th scope="col" className={cell}>Schlüssel und Anteil</th><th scope="col" className={cell + " text-right"}>Ihr Anteil</th>
        </tr></thead>
        <tbody>{statement.lines.map((line, index) => <tr key={index} className="border-b border-border last:border-b-0">
          <td className={cell}>{line.label}</td>
          <td className={amountCell}>{euro(line.totalAmount)}</td>
          <td className={cell}><span className="block">{keyLabel(line.key)}</span><span className="block text-xs text-muted-foreground">{line.basis} · {line.share}</span></td>
          <td className={amountCell + " font-medium"}>{euro(line.amount)}</td>
        </tr>)}</tbody>
      </table>
    </div> : <p className="text-sm text-muted-foreground">Keine Kostenpositionen.</p>}
    <dl className="grid gap-2 rounded-xl bg-surface p-4 text-sm sm:grid-cols-3">
      <div><dt className="text-muted-foreground">Kosten</dt><dd className="font-semibold tabular-nums">{euro(statement.totalCosts)}</dd></div>
      <div><dt className="text-muted-foreground">Vorauszahlungen</dt><dd className="font-semibold tabular-nums">{euro(statement.advances)}</dd></div>
      <div><dt className="text-muted-foreground">{result.isNegative() ? "Guthaben" : "Nachzahlung"}</dt>
        <dd className={"text-lg font-extrabold tabular-nums " + (result.isNegative() ? "text-success" : result.gt(0) ? "text-danger" : "")}>{euro(result.abs())}</dd></div>
    </dl>
    {open?.gt(0) && <p className="text-sm text-warning">Davon sind Vorauszahlungen über {euro(open)} noch offen. Sie bleiben als Forderung bestehen.</p>}
    {heating && <details className="rounded-xl bg-surface p-4"><summary className="cursor-pointer font-medium">Heizkosten laut Messdienst erfassen</summary>
      <div className="mt-4"><MasterForm action={heating.action} hidden={heating.hidden}
        fields={[{ name: "amount", label: "Heizkosten (EUR)", type: "decimal", required: true, value: heating.value }]} submit="Heizkosten speichern" /></div>
    </details>}
  </Section>;
}
