import { z } from "zod";

const money = z.string().regex(/^-?\d+\.\d{2}$/, "Geldbeträge müssen Text mit zwei Nachkommastellen sein.");
const amount = z.string().regex(/^\d+\.\d{2}$/);
const scenarioResult = z.strictObject({
  loan: amount.nullable(), monthly_debt_service: amount.nullable(), monthly_cashflow: money.nullable(),
  maximum_cashflow_neutral_price: amount.nullable(),
});
const verdict = z.strictObject({ self_supporting: z.boolean().nullable(), supported_by_portfolio: z.boolean().nullable() });

export const candidateSchema = z.strictObject({
  format: z.literal("purchase-candidate"), version: z.literal(1), candidate_id: z.uuid(),
  listing: z.strictObject({
    source: z.string().nullable(), url: z.string().nullable(), city: z.string().min(1), state: z.string().min(1),
    price: amount, area_sqm: amount, unit_count: z.int().positive().nullable(), year_built: z.int().nullable(),
    actual_monthly_cold_rent: amount.nullable(), target_monthly_cold_rent: amount.nullable(),
    is_leasehold: z.boolean().nullable(), quotes: z.record(z.string(), z.string()),
  }),
  assumptions: z.strictObject({
    transfer_tax_rate: z.string(), notary_rate: z.string(), land_registry_rate: z.string(), broker_rate: z.string(),
    acquisition_cost_rate: z.string(), interest_rate: z.string(), stress_interest_rate: z.string(), repayment_rate: z.string(),
    maintenance_per_sqm_year: z.string(), management_rate: z.string(), vacancy_rate: z.string(),
    financing: z.strictObject({ purchase_financing_rate: z.string(), acquisition_cost_financing_rate: z.string(), renovation_financing_rate: z.string() }),
    origins: z.record(z.string(), z.string()),
  }),
  renovation: z.strictObject({ amount: amount.nullable(), kind: z.enum(["estimated", "after_inspection"]).nullable() }),
  results: z.strictObject({
    actual_rent: z.strictObject({ normal: scenarioResult, stress: scenarioResult }).nullable(),
    target_rent: z.strictObject({ normal: scenarioResult, stress: scenarioResult }).nullable(),
  }),
  verdicts: z.strictObject({
    actual_rent: z.strictObject({ normal: verdict, stress: verdict }),
    target_rent: z.strictObject({ normal: verdict, stress: verdict }).nullable(),
  }),
  open_points: z.array(z.string()),
});

export type PurchaseCandidate = z.infer<typeof candidateSchema>;

export function parseCandidateText(value: string) {
  let parsed: unknown;
  try { parsed = JSON.parse(value); } catch { throw new Error("Die Datei enthält kein gültiges JSON."); }
  const result = candidateSchema.safeParse(parsed);
  if (!result.success) throw new Error("Die Datei entspricht nicht purchase-candidate Version 1.");
  return { candidate: result.data, payload: parsed as object };
}
