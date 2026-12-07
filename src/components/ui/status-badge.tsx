import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export type StatusTone = "neutral" | "success" | "warning" | "danger" | "muted";

const tones: Record<StatusTone, string> = {
  neutral: "border-primary/40 bg-primary/10 text-primary",
  success: "border-success/40 bg-success/10 text-success",
  warning: "border-warning/40 bg-warning/10 text-warning",
  danger: "border-danger/50 bg-danger/10 text-danger",
  muted: "border-border bg-background text-muted-foreground",
};

// Die Farbe ergänzt den Text und ersetzt ihn nicht: Der Status bleibt ohne Farbwahrnehmung lesbar.
export function StatusBadge({ tone, children }: { tone: StatusTone; children: ReactNode }) {
  return <span className={cn("inline-flex w-fit items-center rounded-full border px-2.5 py-0.5 text-xs font-medium", tones[tone])}>
    {children}
  </span>;
}
