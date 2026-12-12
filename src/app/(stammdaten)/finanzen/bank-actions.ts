"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { currentSession } from "@/modules/authentication/access";
import { allowsAccess } from "@/modules/authentication/policy";
import { bankCsvMaxBytes, bankImportKey, bankRowInput, parseBankCsv } from "@/modules/finance/bank-import";
import { financeOptions } from "@/modules/finance/report";
import { recordPayment, runFinanceWrite } from "@/modules/finance/service";
import { allocationInput, paymentInput } from "@/modules/finance/validation";
import { displayDate } from "@/modules/stammdaten/presentation";
import { MasterDataError } from "@/modules/stammdaten/mutations";
import { idSchema } from "@/modules/stammdaten/validation";

type BankRow = z.output<typeof bankRowInput> & { imported: boolean; ambiguous: boolean; suggestedId?: string };
type Due = { id: string; label: string; available: string };
type Preview = { message?: string; rows?: BankRow[]; dues?: Due[]; debits?: number };
type Confirmation = { message?: string; saved?: boolean };

async function bankImportActor() {
  const session = await currentSession();
  return session && allowsAccess(session, true) ? session.user.id : null;
}

const adminRequired = "Für den Bankabgleich ist ein Administratorkonto mit bestätigter Anmeldung erforderlich.";

export async function previewBankCsv(propertyId: string, _: Preview, form: FormData): Promise<Preview> {
  if (!await bankImportActor()) return { message: adminRequired };
  if (!idSchema.safeParse(propertyId).success) return { message: "Bitte ein gültiges Objekt auswählen." };
  const file = form.get("file");
  if (!(file instanceof File) || !file.size || file.size > bankCsvMaxBytes || !/\.csv$/i.test(file.name)) {
    return { message: "Bitte eine CSV-Datei mit höchstens 256 KB auswählen." };
  }

  try {
    let csv: string;
    try {
      csv = new TextDecoder("utf-8", { fatal: true }).decode(await file.arrayBuffer());
    } catch (cause) {
      if (!(cause instanceof TypeError)) throw cause;
      return { message: "Bitte die CSV-Datei als UTF-8 speichern." };
    }
    const { credits, debits } = parseBankCsv(csv);
    const [existing, options] = await Promise.all([
      getDb().payment.findMany({ where: { bankImportKey: { in: credits.map((row) => bankImportKey(row.reference)) } }, select: { bankImportKey: true } }),
      financeOptions(propertyId),
    ]);
    if (!options.properties.some((property) => property.id === propertyId)) return { message: "Das gewählte Objekt ist nicht verfügbar." };
    const seen = new Set(existing.map((payment) => payment.bankImportKey));
    const dues = options.openDues.map((due) => ({
      id: due.id,
      label: `${due.lease.unit.label} · ${due.kind === "SETTLEMENT" ? "Nebenkosten" : "Miete"} · fällig am ${displayDate(due.dueOn)}`,
      available: due.available.toFixed(2),
    }));
    const rows = credits.map((row) => {
      const imported = seen.has(bankImportKey(row.reference));
      const matches = imported ? [] : options.openDues.filter((due) => due.kind === "RENT"
        && due.period.toISOString().slice(0, 7) === row.receivedOn.slice(0, 7)
        && due.available.eq(row.amount));
      return { ...row, imported, ambiguous: matches.length > 1, suggestedId: matches.length === 1 ? matches[0].id : undefined };
    });
    return { rows, dues, debits };
  } catch (cause) {
    if (cause instanceof MasterDataError) return { message: cause.message };
    console.error("Vorschau für den Bankabgleich fehlgeschlagen.");
    return { message: "Die Vorschau konnte nicht geladen werden." };
  }
}

export async function confirmBankRow(propertyId: string, row: z.input<typeof bankRowInput>, _: Confirmation, form: FormData): Promise<Confirmation> {
  const actor = await bankImportActor();
  if (!actor) return { message: adminRequired };
  const parsed = bankRowInput.safeParse(row);
  const allocation = allocationInput.safeParse({ receivableId: form.get("receivableId"), amount: form.get("allocatedAmount") });
  if (!parsed.success || !allocation.success) return { message: "Bitte eine Forderung und einen gültigen Zuordnungsbetrag wählen." };
  const { reference, ...payment } = parsed.data;
  const entry = paymentInput.safeParse({
    ...payment, propertyId, id: crypto.randomUUID(),
    allocations: [{ receivableId: allocation.data.receivableId, amount: allocation.data.amount.toFixed(2) }],
  });
  if (!entry.success) return { message: "Die Zahlungsdaten sind ungültig." };

  try {
    await runFinanceWrite(() => recordPayment(actor, { ...entry.data, bankImportKey: bankImportKey(reference) }));
  } catch (cause) {
    if (cause instanceof MasterDataError) return { message: cause.message };
    console.error("Bankumsatz konnte nicht gebucht werden.");
    return { message: "Der Bankumsatz konnte nicht gebucht werden." };
  }
  revalidatePath("/finanzen");
  revalidatePath("/dashboard");
  return { saved: true };
}
