import { z } from "zod";

export const leaseDraft = z.strictObject({
  version: z.literal(1),
  party: z.string().regex(/^[A-Z]$/),
  startsOn: z.iso.date().optional(),
  startYear: z.int().min(1900).max(9999).optional(),
  indefinite: z.literal(true).optional(),
  baseRent: z.number().nonnegative(),
  through: z.iso.date().optional(),
  nextRent: z.strictObject({ amount: z.number().nonnegative(), from: z.iso.date() }).optional(),
  deposit: z.number().nonnegative().optional(),
  depositMonths: z.int().positive().optional(),
  depositReportedPresent: z.literal(true).optional(),
  parkingRent: z.number().nonnegative().optional(),
  warmRentReported: z.number().nonnegative().optional(),
  parkingAssignmentOpen: z.literal(true).optional(),
  parkingIncluded: z.literal(true).optional(),
  dueDay: z.int().min(1).max(31).optional(),
  operatingAdvance: z.number().nonnegative().optional(),
  heatingPaidDirectly: z.literal(true).optional(),
  combinedCharges: z.number().nonnegative().optional(),
  availableStartDates: z.array(z.iso.date()).min(1).max(4).optional(),
});


export function draftMonthlyRent(value: unknown, day: string) {
  const result = leaseDraft.safeParse(value);
  if (!result.success) return null;
  const draft = result.data;
  if (draft.startsOn && draft.startsOn > day) return null;
  if (draft.startYear && draft.startYear > Number(day.slice(0, 4))) return null;
  if (draft.nextRent && draft.nextRent.from <= day) return draft.nextRent.amount;
  if (draft.through && draft.through < day) return null;
  return draft.baseRent;
}
