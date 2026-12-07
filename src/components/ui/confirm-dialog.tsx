"use client";

import { useEffect, useId, useRef } from "react";
import { Button } from "@/components/ui/button";

// Bestätigung für gefährliche Aktionen im Stil der Anwendung. Der native Dialog übernimmt Fokusfalle, Escape und
// Hintergrundsperre. Der Fokus startet auf „Abbrechen“, damit ein versehentliches Enter nichts auslöst.
export function ConfirmDialog({ open, message, confirmLabel, onConfirm, onCancel }: {
  open: boolean; message: string; confirmLabel: string; onConfirm: () => void; onCancel: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const title = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) {
      element.showModal();
      cancel.current?.focus();
    } else if (!open && element.open) element.close();
  }, [open]);

  return <dialog ref={dialog} aria-labelledby={title} onClose={() => open && onCancel()}
    className="m-auto w-[min(28rem,calc(100vw-2rem))] rounded-lg border border-border bg-card p-0 text-foreground backdrop:bg-black/60">
    <div className="grid gap-5 p-6">
      <h2 id={title} className="break-words text-lg font-semibold">{message}</h2>
      <div className="flex flex-wrap justify-end gap-3">
        <Button ref={cancel} type="button" onClick={onCancel} className="border border-border bg-transparent text-foreground hover:bg-background">Abbrechen</Button>
        <Button type="button" onClick={onConfirm} className="bg-danger text-background hover:bg-danger/90">{confirmLabel}</Button>
      </div>
    </div>
  </dialog>;
}
