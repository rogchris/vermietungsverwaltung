import { Prisma } from "@/generated/prisma/client";
import { PropertyType } from "@/generated/prisma/enums";
import { states } from "@/modules/properties/validation";
import { getDb } from "@/lib/db";
import { acquisitionScenario, type ScenarioAssumption } from "@/modules/acquisition/calculation";
import { audit, MasterDataError, writeMasterData } from "@/modules/stammdaten/mutations";
import { candidateSchema, type PurchaseCandidate } from "./candidate-schema";

export function saveCandidate(actorId: string, value: unknown) {
  const parsed = candidateSchema.safeParse(value);
  if (!parsed.success) throw new MasterDataError("Die Datei entspricht nicht purchase-candidate Version 1.");
  const candidate = parsed.data;
  const payload = value as Prisma.InputJsonValue;
  return writeMasterData(async (tx) => {
    const existing = await tx.acquisitionCandidate.findUnique({ where: { candidateId: candidate.candidate_id } });
    if (existing) {
      await tx.acquisitionCandidate.update({ where: { candidateId: candidate.candidate_id }, data: { payload, version: { increment: 1 } } });
    } else {
      await tx.acquisitionCandidate.create({ data: { candidateId: candidate.candidate_id, payload } });
    }
    await audit(tx, actorId, existing ? "acquisition.candidate_updated" : "acquisition.candidate_imported", "AcquisitionCandidate", candidate.candidate_id);
    return candidate.candidate_id;
  });
}

export async function candidate(id: string) {
  const row = await getDb().acquisitionCandidate.findUnique({
    where: { candidateId: id },
    include: { project: { include: { scenarios: { include: { loans: { where: { archivedAt: null, startsMonth: 1 }, include: { extraPayments: true } } } } } } },
  });
  if (!row) return null;
  const parsed = candidateSchema.safeParse(row.payload);
  if (!parsed.success) throw new MasterDataError("Der gespeicherte Kandidat ist nicht mehr gültig.");
  return { ...row, data: parsed.data };
}

export function importCandidateIds() {
  return getDb().acquisitionCandidate.findMany({
    select: { candidateId: true, version: true, updatedAt: true, payload: true, projectId: true },
    orderBy: { updatedAt: "desc" }, take: 100,
  });
}

export type TakeoverInput = {
  candidateId: string; name: string; street: string; houseNumber: string; postalCode: string;
  type: typeof PropertyType[keyof typeof PropertyType];
  expectedAnnualRent: string;
};

export function takeoverCandidate(actorId: string, input: TakeoverInput) {
  return writeMasterData(async (tx) => {
    const imported = await tx.acquisitionCandidate.findUnique({ where: { candidateId: input.candidateId } });
    if (!imported) throw new MasterDataError("ImmoRadar-Kandidat nicht gefunden.");
    if (imported.projectId) return imported.projectId;
    const parsed = candidateSchema.safeParse(imported.payload);
    if (!parsed.success) throw new MasterDataError("Der gespeicherte Kandidat ist nicht gültig.");
    const listing = parsed.data.listing;
    const state = Object.entries(states).find(([, label]) => label === listing.state)?.[0];
    if (!state) throw new MasterDataError("Das Bundesland des Kandidaten ist nicht bekannt.");
    const id = crypto.randomUUID();
    const project = await tx.acquisitionProject.create({ data: {
      id, name: input.name, street: input.street, houseNumber: input.houseNumber, postalCode: input.postalCode,
      city: listing.city, state, type: input.type, builtYear: listing.year_built,
      landArea: null, livingArea: new Prisma.Decimal(listing.area_sqm), purchasePrice: new Prisma.Decimal(listing.price),
      description: "Aus ImmoRadar übernommener Kaufkandidat " + input.candidateId,
      condition: "", renovationNotes: "", expectedAnnualRent: new Prisma.Decimal(input.expectedAnnualRent),
      vacancyRate: new Prisma.Decimal(parsed.data.assumptions.vacancy_rate),
    } });
    await tx.acquisitionCandidate.update({ where: { candidateId: input.candidateId }, data: { projectId: id } });
    await audit(tx, actorId, "acquisition.candidate_taken_over", "AcquisitionProject", id);
    return project.id;
  });
}

export function compareCandidate(candidate: PurchaseCandidate, project: {
  purchasePrice: Prisma.Decimal;
  scenarios: (ScenarioAssumption & { kind: string; loans: {
    label: string; principal: Prisma.Decimal; annualRate: Prisma.Decimal; initialRepayment: Prisma.Decimal;
    fixedMonths: number; startsMonth: number; extraPayments: { month: number; amount: Prisma.Decimal }[];
  }[] })[];
}) {
  const scenario = project.scenarios.find((item) => item.kind === "BASE");
  if (!scenario || !scenario.loans.length) return [];
  const assumptions = scenario;
  const stressRate = new Prisma.Decimal(candidate.assumptions.stress_interest_rate).times(100);
  const loans = scenario.loans;
  return (["actual_rent", "target_rent"] as const).flatMap((key) => {
    const monthlyRent = candidate.listing[key === "actual_rent" ? "actual_monthly_cold_rent" : "target_monthly_cold_rent"];
    if (!monthlyRent) return [];
    return (["normal", "stress"] as const).flatMap((stress) => {
      const source = candidate.results[key]?.[stress].monthly_cashflow;
      if (source == null) return [];
      const annualized = new Prisma.Decimal(monthlyRent).times(12);
      const calcAssumptions = { ...assumptions, annualRent: annualized };
      const calcLoans = loans.map((loan) => ({ ...loan, annualRate: stress === "stress" ? stressRate : loan.annualRate }));
      const result = acquisitionScenario(project.purchasePrice, calcAssumptions, calcLoans);
      const monthly = result.cashflow.div(12).toDecimalPlaces(2);
      const difference = monthly.minus(source).toDecimalPlaces(2);
      return [{ rent: key, stress, source: new Prisma.Decimal(source).toFixed(2), management: monthly.toFixed(2), difference: difference.toFixed(2), exceedsTolerance: difference.abs().gt(1) }];
    });
  });
}
