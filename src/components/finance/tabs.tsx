import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { financeViewQuery, financeViews, type FinanceView } from "@/modules/finance/presentation";

// Tabs als Links: jede Ansicht hat eine eigene Adresse, funktioniert ohne JavaScript und bleibt nach dem Speichern erhalten.
export function FinanceTabs({ query, current, counts }: { query: string; current: FinanceView; counts: Record<FinanceView, number> }) {
  return <nav aria-label="Finanzbereiche" className="flex gap-1 overflow-x-auto rounded-lg border border-border bg-card p-1">
    {(Object.keys(financeViews) as FinanceView[]).map((view) => <Link key={view} href={"/finanzen" + financeViewQuery(query, view)}
      aria-current={view === current ? "page" : undefined} className={cn(
        "flex min-h-11 shrink-0 items-center gap-2 rounded-md px-4 text-sm font-medium",
        view === current ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-background hover:text-foreground",
      )}>
      {financeViews[view]}<span className="tabular-nums opacity-80">({counts[view]})</span>
    </Link>)}
  </nav>;
}

// Horizontal scrollbare Tabelle. Der Container ist fokussierbar, damit sie auch per Tastatur gescrollt werden kann.
export type Column = { label: string; numeric?: boolean };

export function FinanceTable({ label, columns, children }: { label: string; columns: Column[]; children: ReactNode }) {
  return <div className="overflow-x-auto rounded-md border border-border" tabIndex={0} role="region" aria-label={label}>
    <table className="w-full min-w-[40rem] text-left text-sm">
      <caption className="sr-only">{label}</caption>
      <thead><tr className="border-b border-border">
        {columns.map((column) => <th key={column.label} scope="col"
          className={cn("whitespace-nowrap p-3 text-xs font-medium text-muted-foreground", column.numeric && "text-right")}>{column.label}</th>)}
      </tr></thead>
      <tbody>{children}</tbody>
    </table>
  </div>;
}

export const cell = "p-3 align-top";
export const amountCell = "whitespace-nowrap p-3 text-right align-top tabular-nums";
