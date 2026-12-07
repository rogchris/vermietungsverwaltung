"use client";

import Link from "next/link";
import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

function StateFrame({ title, children, actions }: { title: string; children: ReactNode; actions: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  // Der Fokus springt auf die Überschrift, damit Tastatur- und Screenreader-Nutzer den Zustandswechsel bemerken.
  useEffect(() => heading.current?.focus(), []);
  return <section className="grid gap-4 rounded-lg border border-border bg-card p-6">
    <h1 ref={heading} tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">{title}</h1>
    <div className="grid gap-2 text-sm text-muted-foreground">{children}</div>
    <div className="flex flex-wrap items-center gap-4">{actions}</div>
  </section>;
}

const homeLink = <Link href="/dashboard" className="flex min-h-11 items-center text-sm text-primary underline">Zum Dashboard</Link>;

// Zeigt keine Fehlermeldung aus der Anwendung an, sondern nur die von Next.js vergebene Referenz für das Serverprotokoll.
export function ErrorState({ digest, retry }: { digest?: string; retry: () => void }) {
  return <StateFrame title="Die Seite konnte nicht geladen werden" actions={<>
    <Button onClick={retry}>Erneut versuchen</Button>{homeLink}
  </>}>
    <p>Beim Laden ist ein unerwarteter Fehler aufgetreten. Versuche es erneut. Bleibt der Fehler bestehen, gib die Fehlerreferenz an.</p>
    {digest && <p>Fehlerreferenz: <code className="text-foreground">{digest}</code></p>}
  </StateFrame>;
}

export function NotFoundState() {
  return <StateFrame title="Seite nicht gefunden" actions={homeLink}>
    <p>Die Adresse ist ungültig oder der Datensatz existiert nicht mehr.</p>
  </StateFrame>;
}
