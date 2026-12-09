import type { ReactNode } from "react";
import { MasterNavigation } from "@/components/stammdaten/navigation";

export default function MasterDataLayout({ children }: { children: ReactNode }) {
  return <div className="grid gap-6 pb-20 md:pb-0">
    <MasterNavigation />
    <div className="grid min-w-0 gap-6">{children}</div>
  </div>;
}
