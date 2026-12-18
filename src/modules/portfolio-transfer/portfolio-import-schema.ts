import { ChargeMode, RentModel } from "@/generated/prisma/enums";
import { z } from "zod";

const money = z.string().regex(/^\d{1,12}(?:\.\d{1,2})?$/);
const day = z.iso.date();

const condition = z.strictObject({
  effectiveFrom: day,
  baseRent: money,
  operatingCosts: money.nullable(),
  operatingMode: z.enum(ChargeMode),
  heatingCosts: money.nullable(),
  heatingMode: z.enum(ChargeMode),
});

const lease = z.strictObject({
  startsOn: day,
  startApproximate: z.boolean().default(false),
  endsOn: day.nullable(),
  receivablesFrom: day,
  rentModel: z.enum(RentModel),
  dueDay: z.number().int().min(1).max(31),
  deposit: money.nullable(),
  depositTerms: z.string().max(2000),
  terms: z.array(condition).min(1).max(100),
}).superRefine((value, context) => {
  const first = value.terms[0];
  if (first?.effectiveFrom !== value.startsOn) {
    context.addIssue({ code: "custom", path: ["terms"], message: "Die erste Mietkondition muss am Vertragsbeginn gelten." });
  }
  for (let index = 0; index < value.terms.length; index++) {
    const term = value.terms[index];
    if (term.effectiveFrom < value.startsOn || (value.endsOn && term.effectiveFrom > value.endsOn)) {
      context.addIssue({ code: "custom", path: ["terms", index, "effectiveFrom"], message: "Mietkondition liegt außerhalb der Vertragslaufzeit." });
    }
    if (index && term.effectiveFrom <= value.terms[index - 1].effectiveFrom) {
      context.addIssue({ code: "custom", path: ["terms", index, "effectiveFrom"], message: "Mietkonditionen müssen eindeutig und aufsteigend sortiert sein." });
    }
  }
  if (value.endsOn && value.endsOn < value.startsOn) {
    context.addIssue({ code: "custom", path: ["endsOn"], message: "Vertragsende liegt vor dem Vertragsbeginn." });
  }
  if (value.receivablesFrom < value.startsOn || (value.endsOn && value.receivablesFrom > value.endsOn)) {
    context.addIssue({ code: "custom", path: ["receivablesFrom"], message: "Forderungsbeginn muss innerhalb der Vertragslaufzeit liegen." });
  }
});

const valuation = z.strictObject({
  on: day,
  amount: money,
  source: z.string().trim().min(1).max(160),
});

const property = z.strictObject({
  id: z.uuid(),
  bankFinancing: z.strictObject({
    reportedOn: day,
    balance: money.nullable(),
    monthlyPayment: money.nullable(),
    monthlyOwnerCosts: money.nullable(),
    rentIsNet: z.boolean(),
    approximate: z.boolean(),
  }),
  valuations: z.array(valuation).max(100),
});

const unitLease = z.strictObject({
  propertyId: z.uuid(),
  unitLabel: z.string().trim().min(1).max(80),
  lease,
});

export const portfolioImportFileSchema = z.strictObject({
  format: z.literal("portfolio-import"),
  version: z.literal(1),
  importId: z.uuid(),
  properties: z.array(property).min(1).max(500),
  leases: z.array(unitLease).min(1).max(5000),
}).superRefine((value, context) => {
  const propertyIds = new Set<string>();
  for (const [index, item] of value.properties.entries()) {
    if (propertyIds.has(item.id)) context.addIssue({ code: "custom", path: ["properties", index, "id"], message: "Objekt wurde mehrfach aufgeführt." });
    propertyIds.add(item.id);
    const dates = new Set<string>();
    for (const [valuationIndex, itemValuation] of item.valuations.entries()) {
      if (dates.has(itemValuation.on)) context.addIssue({ code: "custom", path: ["properties", index, "valuations", valuationIndex, "on"], message: "Bewertungsstichtag ist doppelt." });
      dates.add(itemValuation.on);
    }
  }
  const units = new Set<string>();
  for (const [index, item] of value.leases.entries()) {
    if (!propertyIds.has(item.propertyId)) context.addIssue({ code: "custom", path: ["leases", index, "propertyId"], message: "Vertragsobjekt benötigt einen Finanzierungsdatensatz." });
    const key = item.propertyId + "\u0000" + item.unitLabel;
    if (units.has(key)) context.addIssue({ code: "custom", path: ["leases", index, "unitLabel"], message: "Einheit wurde mehrfach aufgeführt." });
    units.add(key);
  }
});

export type PortfolioImportFile = z.infer<typeof portfolioImportFileSchema>;
