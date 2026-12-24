"use server";
import { requireAccess } from "@/modules/authentication/access";
import { getDb } from "@/lib/db";
import { MasterDataError } from "@/modules/stammdaten/mutations";
import { idSchema } from "@/modules/stammdaten/validation";
import { change, revise } from "@/modules/valuation/write";
import { collect } from "@/modules/valuation/finance";
import { market } from "@/modules/valuation/market";
import { assessmentNotes, interpret, sign } from "@/modules/valuation/analysis";
import { provider, type AIFailure } from "@/modules/ai/provider";
import { enqueueReport } from "@/modules/reports/jobs";
import { berlinToday } from "@/modules/stammdaten/calendar";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/modules/stammdaten/form-state";

export async function saveValuation(id: string, _: FormState, form: FormData) {
  const session = await requireAccess();
  if (session.user.role !== "ADMIN" || !idSchema.safeParse(id).success)
    return { message: "Keine Schreibberechtigung." };
  const parsed = change.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { message: "Bitte Betrag, Datum und Pflichtfelder prüfen." };
  let message;
  try {
    message = await revise(session.user.id, id, parsed.data);
  } catch (e) {
    if (e instanceof MasterDataError) return { message: e.message };
    throw e;
  }
  revalidatePath("/dashboard");
  revalidatePath("/immobilien/" + id);
  redirect("/immobilien/" + id + "?bewertung=" + encodeURIComponent(message || "Gespeichert.") + "#wert");
}
export async function queueValue(id: string | null, _: FormState, form: FormData) {
  const session = await requireAccess();
  const token = z
    .string()
    .max(6000)
    .optional()
    .parse(form.get("approval") ?? undefined);
  try {
    await enqueueReport(
      session.user.id,
      idSchema.parse(form.get("job")),
      idSchema.nullable().parse(id),
      "VALUATION",
      berlinToday(),
      1,
      undefined,
      token,
    );
  } catch (e) {
    if (e instanceof MasterDataError) return { message: e.message };
    throw e;
  }
  redirect("/berichte");
}
const limits = new Map<string, number>();
export type AnalysisResult =
  ({ status: "ok"; text: string; token: string }
  | { status: AIFailure | "cooldown" | "forbidden" | "missing-data" | "internal" })
  & { assessment?: ReturnType<typeof assessmentNotes> };
export async function analyze(id: string | null, classification = false): Promise<AnalysisResult> {
  const { user } = await requireAccess();
  idSchema.nullable().parse(id);
  const data = classification ? null : await collect(getDb(), id, (await market()).all);
  if (data && !data.items.length) return { status: "missing-data", assessment: [] };
  const assessment = data ? assessmentNotes(data) : undefined;
  const ai = provider();
  if (!ai) return { status: "disabled", assessment };
  if (classification && user.role !== "ADMIN") return { status: "forbidden" };
  const now = Date.now();
  if ((limits.get(user.id) ?? 0) > now) return { status: "cooldown", assessment };
  limits.set(user.id, now + 15000);
  if (classification && id) {
    const expense = await getDb().expense.findFirst({ where: { id, voidedOn: null }, select: { category: true } });
    if (!expense) return { status: "missing-data" };
    const result = await ai.generate(
      "Nur allgemeine Orientierung zur Kostenart " +
        expense.category +
        ". Prüfkriterien für investive Sanierung vs. laufenden Aufwand. Keine Beträge. JSON: einordnung (investiv, laufend oder prüfen), grund (maximal 300 Zeichen).",
      z.strictObject({ einordnung: z.enum(["investiv", "laufend", "prüfen"]), grund: z.string().max(300) }),
      "json",
    );
    return result.status === "ok"
      ? { status: "ok", text: result.value.einordnung + " · " + result.value.grund, token: "" }
      : { status: result.status };
  }
  if (!data) return { status: "missing-data" };
  const result = await interpret(ai, data, id === null);
  if (result.status !== "ok") return { status: result.status, assessment };
  const text = [result.value.zusammenfassung, ...result.value.hinweise].join("\n");
  return { status: "ok", text, token: sign(text, user.id, id, data) + text, assessment };
}
