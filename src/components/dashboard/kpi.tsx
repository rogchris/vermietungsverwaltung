import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import type { StatusTone } from "@/components/ui/status-badge";

const values: Record<StatusTone, string> = {
  neutral: "text-foreground",
  success: "text-success",
  warning: "text-warning",
  danger: "text-danger",
  muted: "text-foreground",
};

export type Kpi = { label: string; value: ReactNode; hint: ReactNode; tone: StatusTone };

// Kennzahlen als Beschreibungsliste: Screenreader lesen Bezeichnung und Wert zusammen. Die Farbe ergänzt nur den Text.
export function KpiTiles({ items }: { items: Kpi[] }) {
  return <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {items.map(({ label, value, hint, tone }) => <div key={label}
      className="grid min-w-0 content-start gap-1 rounded-xl bg-surface p-4">
      <dt className="text-sm font-medium text-muted-foreground">{label}</dt>
      <dd className={cn("break-words text-xl font-extrabold tabular-nums sm:text-2xl", values[tone])}>{value}</dd>
      <dd className="text-xs text-muted-foreground">{hint}</dd>
    </div>)}
  </dl>;
}
