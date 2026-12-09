import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Building2 } from "lucide-react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vermietungsverwaltung",
  description: "Privater Arbeitsbereich für die Immobilienverwaltung.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="de">
    <body className="min-h-dvh">
      <header>
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 pt-6 sm:px-8">
          <span aria-hidden="true" className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary text-primary-foreground">
            <Building2 className="size-5" />
          </span>
          <div>
            <p className="text-lg font-extrabold tracking-tight">Vermietungs Tool</p>
            <p className="text-xs font-medium text-muted-foreground">Immobilienverwaltung</p>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-5 py-6 sm:px-8 sm:py-8">{children}</main>
    </body>
  </html>;
}
