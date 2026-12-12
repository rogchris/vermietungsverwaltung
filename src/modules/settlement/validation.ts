import { z } from "zod";
import { AllocationKey, OperatingCostType } from "@/generated/prisma/enums";
import { Prisma } from "@/generated/prisma/client";
import { date, decimal, idSchema, integer, optional, requiredText } from "@/modules/stammdaten/validation";

export const settingKeyInput = z.object({ propertyId: idSchema, costType: z.enum(OperatingCostType), key: z.enum(AllocationKey) });
export const occupancyInput = z.object({ leaseId: idSchema, effectiveFrom: date, persons: integer(0, 50) });
export const yearSchema = z.coerce.number().int().min(1990).max(2199);
export const heatingInput = z.object({ leaseId: idSchema, year: yearSchema, amount: decimal(14).transform((value) => new Prisma.Decimal(value))
  .refine((value) => value.gte(0), "Der Betrag darf nicht negativ sein."), documentId: optional(idSchema).optional() });
export const settlementTarget = z.object({ propertyId: idSchema, year: yearSchema });
export const voidSettlementInput = z.object({ id: idSchema, reason: requiredText(500) });
