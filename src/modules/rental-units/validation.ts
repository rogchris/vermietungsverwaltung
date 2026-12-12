import { z } from "zod";
import { UnitStatus, UnitUse } from "@/generated/prisma/enums";
import { date, idSchema, decimal, integer, optional, optionalText, requiredText } from "../stammdaten/validation";

export const editableUnitStatuses = [UnitStatus.VACANT, UnitStatus.RENTED, UnitStatus.RENOVATION, UnitStatus.UNRENTABLE] as const;

export const unitInput = z.object({
  label: requiredText(80),
  floor: optional(optionalText(60)),
  livingArea: decimal(10),
  rooms: optional(decimal(3)),
  use: z.enum(UnitUse),
  status: z.enum(editableUnitStatuses),
  features: optionalText(4000),
  parkingSpaces: integer(0, 999),
});

export const repairInput = z.object({
  completedOn: date,
  description: requiredText(500),
  vendor: optionalText(160),
  expenseId: optional(idSchema),
});
