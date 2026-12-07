"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BarChart3, Building2, Ellipsis, FileText, FolderOpen, KeyRound, LayoutDashboard, Users, Wallet, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

type Destination = { href: string; label: string; icon: LucideIcon; mobile: boolean; also?: string[] };

// Auf dem Smartphone passen fünf Ziele in die untere Leiste, die übrigen erreicht man über „Mehr“.
// Ab der mittleren Breite zeigt die Pillenleiste alle Bereiche direkt.
const destinations: Destination[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, mobile: true },
  { href: "/immobilien", label: "Immobilien", icon: Building2, mobile: true, also: ["/einheiten"] },
  { href: "/mieter", label: "Mieter", icon: Users, mobile: false },
  { href: "/mietvertraege", label: "Mietverträge", icon: FileText, mobile: false },
  { href: "/finanzen", label: "Finanzen", icon: Wallet, mobile: true },
  { href: "/dokumente", label: "Dokumente", icon: FolderOpen, mobile: false },
  { href: "/berichte", label: "Berichte", icon: BarChart3, mobile: false },
  { href: "/ankauf", label: "Ankauf", icon: KeyRound, mobile: true },
  { href: "/mehr", label: "Mehr", icon: Ellipsis, mobile: true },
];

const within = (path: string, href: string) => path === href || path.startsWith(href + "/");

export function MasterNavigation() {
  const path = usePathname();
  const secondary = destinations.some((item) => !item.mobile && within(path, item.href));
  // Smartphone: feste Leiste unten. Ab mittlerer Breite: Pillenleiste über dem Inhalt, die bei Bedarf umbricht.
  return <nav aria-label="Stammdaten" className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-5 border-t border-border bg-card px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] md:static md:flex md:flex-wrap md:gap-1 md:rounded-[1.75rem] md:border-0 md:p-1.5">
    {destinations.map(({ href, label, icon: Icon, mobile, also = [] }) => {
      const active = [href, ...also].some((route) => within(path, route));
      // „Mehr“ steht auf dem Smartphone stellvertretend für die ausgeblendeten Bereiche.
      const standsIn = href === "/mehr" && secondary;
      return <Link key={href} href={href} aria-current={active ? "page" : undefined} className={cn(
        "flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl px-1 text-xs font-medium text-muted-foreground hover:bg-surface hover:text-foreground md:min-h-11 md:flex-row md:gap-2 md:rounded-full md:px-3 md:text-sm",
        !mobile && "hidden md:flex",
        active && "bg-primary-soft font-semibold text-primary md:bg-primary md:text-primary-foreground md:hover:bg-primary md:hover:text-primary-foreground",
        standsIn && "max-md:bg-primary-soft max-md:font-semibold max-md:text-primary",
      )}>
        <Icon className="size-5 shrink-0 md:size-4" aria-hidden="true" /> <span className="truncate">{label}</span>
      </Link>;
    })}
  </nav>;
}
