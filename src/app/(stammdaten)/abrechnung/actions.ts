"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { currentSession } from "@/modules/authentication/access";
import { allowsAccess } from "@/modules/authentication/policy";
import { MasterDataError } from "@/modules/stammdaten/mutations";
import type { FormState } from "@/modules/stammdaten/form-state";
import { runFinanceWrite } from "@/modules/finance/service";
import { heatingInput, settlementTarget, voidSettlementInput } from "@/modules/settlement/validation";
import { finalizeSettlement, setHeatingCharge, voidSettlement } from "@/modules/settlement/service";
import { enqueueReport } from "@/modules/reports/jobs";
import { idSchema } from "@/modules/stammdaten/validation";

function returnTo(form: FormData) {
  const candidate = form.get("returnTo");
  return typeof candidate === "string" && /^\/abrechnung\?objekt=[\da-f-]{36}&jahr=\d{4}$/.test(candidate) ? candidate : "/abrechnung";
}

export async function submit<T>(schema: z.ZodType<T>, form: FormData, operation: (actor: string, data: T) => Promise<unknown>, notice = "gespeichert") {
  const session = await currentSession();
  if (!session || !allowsAccess(session, true)) return { message: "Für diese Änderung ist ein Administratorkonto mit bestätigter Anmeldung erforderlich." };
  const values = schema.safeParse(Object.fromEntries(form));
  if (!values.success) return { message: "Bitte prüfe die markierten Angaben.", errors: z.flattenError(values.error).fieldErrors };
  try { await runFinanceWrite(() => operation(session.user.id, values.data)); } catch (cause) {
    if (cause instanceof MasterDataError) return { message: cause.message };
    console.error("Nebenkostenvorgang fehlgeschlagen.");
    return { message: "Der Vorgang konnte nicht gespeichert werden." };
  }
  revalidatePath("/", "layout");
  const target = returnTo(form);
  redirect(target + (target.includes("?") ? "&" : "?") + "meldung=" + notice);
}

export async function heatingAction(_: FormState, form: FormData): Promise<FormState> {
  return submit(heatingInput, form, setHeatingCharge);
}

export async function finalizeAction(_: FormState, form: FormData): Promise<FormState> {
  return submit(settlementTarget, form, (actor, data) => finalizeSettlement(actor, data.propertyId, data.year), "festgeschrieben");
}

// PDFs dürfen alle angemeldeten Rollen erzeugen. Der Download ist wie alle Berichte an das eigene Konto gebunden.
export async function pdfAction(_: FormState, form: FormData): Promise<FormState> {
  const session = await currentSession();
  if (!session || !allowsAccess(session)) return { message: "Bitte erneut anmelden." };
  const values = settlementTarget.extend({ statementId: idSchema }).safeParse(Object.fromEntries(form));
  if (!values.success) return { message: "Bitte prüfe die Auswahl." };
  try {
    await enqueueReport(session.user.id, crypto.randomUUID(), values.data.propertyId, "SETTLEMENT", new Date(Date.UTC(values.data.year, 0, 1)), 12, values.data.statementId);
  } catch (cause) {
    if (cause instanceof MasterDataError) return { message: cause.message };
    return { message: "Der Berichtsauftrag konnte nicht gespeichert werden." };
  }
  redirect("/berichte?auftrag=1");
}

export async function voidAction(_: FormState, form: FormData): Promise<FormState> {
  return submit(voidSettlementInput, form, voidSettlement, "storniert");
}
