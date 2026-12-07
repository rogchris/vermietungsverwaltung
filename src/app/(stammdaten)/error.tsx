"use client";

import { ErrorState } from "@/components/ui/page-state";

export default function PageError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : undefined;
  return <ErrorState digest={digest} retry={retry} />;
}
