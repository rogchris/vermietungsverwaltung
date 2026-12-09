import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { financeViewQuery, financeViews, type FinanceView } from "@/modules/finance/presentation";

// Tabs als Links: jede Ansicht hat eine eigene Adresse, funktioniert ohne JavaScript und bleibt nach dem Speichern erhalten.
export function FinanceTabs({ query, current, counts }: { query: string; current: FinanceView; counts: Record<FinanceView, number> }) {
  return <nav aria-label="Finanzbereiche" className="grid grid-cols-3 gap-1 rounded-2xl bg-card p-1 sm:flex sm:w-fit sm:rounded-full">
    {(Object.keys(financeViews) as FinanceView[]).map((view) => <Link key={view} href={"/finanzen" + financeViewQuery(query, view)}
      aria-current={view === current ? "page" : undefined} className={cn(
        "flex min-h-11 min-w-0 flex-col items-center justify-center rounded-xl px-2 py-1 text-sm font-semibold sm:flex-row sm:gap-2 sm:rounded-full sm:px-5",
        view === current ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-surface hover:text-foreground",
      )}>
      <span className="max-w-full truncate">{financeViews[view]}</span><span className="text-xs tabular-nums opacity-80 sm:text-sm">({counts[view]})</span>
    </Link>)}
  </nav>;
}

// Horizontal scrollbare Tabelle. Der Container ist fokussierbar, damit sie auch per Tastatur gescrollt werden kann.
export type Column = { label: string; numeric?: boolean };

export function FinanceTable({ label, columns, children, compact = false }: { label: string; columns: Column[]; children: ReactNode; compact?: boolean }) {
  return <div className="overflow-x-auto rounded-xl border border-border bg-card" tabIndex={0} role="region" aria-label={label}>
    <table className={cn("w-full text-left text-sm", compact ? "min-w-[20rem]" : "min-w-[40rem]")}>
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
