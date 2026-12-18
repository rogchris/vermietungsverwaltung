"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { FormState } from "@/modules/stammdaten/form-state";
import { idSchema, versionSchema } from "@/modules/stammdaten/validation";
import { MasterDataError } from "@/modules/stammdaten/mutations";
import { acquireInput, loanInput, projectInput, scenarioInput } from "@/modules/acquisition/validation";
import { archiveLoan, convertProject, saveLoan, saveProject, saveScenario } from "@/modules/acquisition/service";
import { saveCandidate, takeoverCandidate } from "@/modules/portfolio-transfer/candidate-service";
import { currentSession } from "@/modules/authentication/access";
import { allowsAccess } from "@/modules/authentication/policy";

const version = z.object({ version: versionSchema });

async function submit<T>(schema: z.ZodType<T>, form: FormData, operation: (actor: string, values: T) => Promise<string>) {
  const session = await currentSession();
  if (!session || !allowsAccess(session, true)) return { message: "Für diese Änderung ist ein Administratorkonto mit bestätigter Anmeldung erforderlich." };
  const result = schema.safeParse(Object.fromEntries(form));
  if (!result.success) return { message: "Bitte prüfe die markierten Angaben.", errors: z.flattenError(result.error).fieldErrors };
  let href: string;
  try { href = await operation(session.user.id, result.data); } catch (cause) {
    if (cause instanceof MasterDataError) return { message: cause.message };
    console.error("Ankaufsvorgang fehlgeschlagen.");
    return { message: "Der Vorgang konnte nicht gespeichert werden." };
  }
  revalidatePath("/", "layout");
  redirect(href);
}

function target(id: string) {
  if (!idSchema.safeParse(id).success) throw new MasterDataError("Ungültige Vorgangsnummer.");
  return id;
}

export async function createProjectAction(_: FormState, form: FormData) {
  return submit(projectInput.extend({ id: idSchema }), form, async (actor, { id, ...data }) => {
    await saveProject(actor, id, data);
    return `/ankauf/${id}?meldung=gespeichert`;
  });
}

export async function updateProjectAction(id: string, _: FormState, form: FormData) {
  return submit(projectInput.extend(version.shape), form, async (actor, { version, ...data }) => {
    await saveProject(actor, target(id), data, version);
    return `/ankauf/${id}?meldung=gespeichert`;
  });
}

export async function saveScenarioAction(id: string, _: FormState, form: FormData) {
  return submit(scenarioInput.extend(version.shape), form, async (actor, { version, ...data }) => {
    await saveScenario(actor, target(id), version, data);
    return `/ankauf/${id}?szenario=${data.kind}&meldung=gespeichert`;
  });
}

export async function saveLoanAction(projectId: string, scenarioId: string, _: FormState, form: FormData) {
  return submit(loanInput.safeExtend(version.shape), form, async (actor, { version, ...data }) => {
    const kind = await saveLoan(actor, target(projectId), target(scenarioId), version, data);
    return `/ankauf/${projectId}?szenario=${kind}&meldung=gespeichert`;
  });
}

export async function convertAction(id: string, _: FormState, form: FormData) {
  return submit(acquireInput, form, async (actor, { version, purchaseDate }) => {
    const property = await convertProject(actor, target(id), version, purchaseDate);
    return `/immobilien/${property}?meldung=uebernommen`;
  });
}

export async function archiveLoanAction(projectId: string, id: string, _: FormState, form: FormData) {
  return submit(version, form, async (actor, { version }) => {
    const kind = await archiveLoan(actor, target(projectId), target(id), version);
    return `/ankauf/${projectId}?szenario=${kind}&meldung=gespeichert`;
  });
}

export async function importCandidateAction(form: FormData): Promise<void> {
  const session = await currentSession();
  if (!session || !allowsAccess(session, true)) redirect("/ankauf/kandidaten?fehler=zugriff");
  const file = form.get("candidate");
  if (!(file instanceof File) || file.size < 1 || file.size > 512_000) redirect("/ankauf/kandidaten?fehler=datei");
  let id: string;
  try {
    const value: unknown = JSON.parse(await file.text());
    id = await saveCandidate(session.user.id, value);
  } catch {
    redirect("/ankauf/kandidaten?fehler=format");
  }
  redirect("/ankauf/kandidaten/" + id + "?meldung=importiert");
}

export async function takeoverCandidateAction(form: FormData): Promise<void> {
  const session = await currentSession();
  if (!session || !allowsAccess(session, true)) redirect("/ankauf?kandidatenfehler=zugriff");
  const schema = z.object({
    candidateId: z.uuid(), name: z.string().trim().min(1).max(120), street: z.string().trim().min(1).max(120),
    houseNumber: z.string().trim().min(1).max(20), postalCode: z.string().trim().regex(/^\d{5}$/),
    type: z.enum(["SINGLE_FAMILY", "MULTI_FAMILY", "CONDOMINIUM", "MIXED_USE", "OTHER"]),
    expectedAnnualRent: z.string().regex(/^\d{1,12}(?:[.,]\d{1,2})?$/),
  });
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) redirect("/ankauf/kandidaten/" + encodeURIComponent(String(form.get("candidateId"))) + "?fehler=pflichtangaben");
  try {
    const input = { ...parsed.data, expectedAnnualRent: parsed.data.expectedAnnualRent.replace(",", ".") };
    await takeoverCandidate(session.user.id, input);
  } catch {
    redirect("/ankauf/kandidaten/" + parsed.data.candidateId + "?fehler=uebernahme");
  }
  redirect("/ankauf/kandidaten/" + parsed.data.candidateId + "?uebernommen=1");
}
