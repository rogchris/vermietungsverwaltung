import Link from "next/link";
import { CircleCheck } from "lucide-react";
import { cn } from "@/lib/utils";
import type { OnboardingStep } from "@/modules/onboarding/steps";

// Checkliste für den Einstieg. Der nächste offene Schritt ist hervorgehoben, erledigte Schritte bleiben zur Orientierung sichtbar.
export function OnboardingChecklist({ steps, canEdit }: { steps: OnboardingStep[]; canEdit: boolean }) {
  const done = steps.filter((step) => step.done).length;
  const next = steps.find((step) => !step.done);
  return <section aria-labelledby="erste-schritte" className="grid gap-4 rounded-lg border border-primary/40 bg-card p-4 sm:p-6">
    <div className="grid gap-1">
      <h2 id="erste-schritte" className="text-lg font-semibold">Erste Schritte</h2>
      <p className="text-sm text-muted-foreground">
        {done} von {steps.length} erledigt. {canEdit ? "In dieser Reihenfolge ist der Bestand am schnellsten startklar." :
          "Ein Administrator richtet den Bestand ein. Danach erscheinen hier Kennzahlen und Aufgaben."}
      </p>
      <div aria-hidden="true" className="mt-2 h-2 rounded bg-border"><div className="h-2 rounded bg-primary" style={{ width: `${(done / steps.length) * 100}%` }} /></div>
    </div>
    <ol className="grid gap-2">
      {steps.map((step, index) => {
        const current = step === next;
        return <li key={step.key} className={cn("flex items-start gap-3 rounded-md border border-border p-3", current && "border-primary bg-background")}>
          {step.done ? <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden="true" /> :
            <span aria-hidden="true" className={cn("grid size-5 shrink-0 place-items-center rounded-full border text-xs tabular-nums",
              current ? "border-primary text-primary" : "border-border text-muted-foreground")}>{index + 1}</span>}
          <div className="grid min-w-0 flex-1 gap-1">
            <span className={cn("font-medium", step.done && "text-muted-foreground line-through")}>
              {step.title}<span className="sr-only">{step.done ? " – erledigt" : " – offen"}</span>
            </span>
            {!step.done && <span className="text-sm text-muted-foreground">{step.description}</span>}
            {!step.done && canEdit && (step.href ?
              <Link href={step.href} className={cn("mt-1 w-fit text-sm underline", current ? "font-semibold text-primary" : "text-primary")}>{step.action}</Link> :
              <span className="text-xs text-muted-foreground">Erst nach dem vorherigen Schritt möglich.</span>)}
          </div>
        </li>;
      })}
    </ol>
  </section>;
}
