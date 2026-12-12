import { z } from "zod";
import { AllocationKey, OperatingCostType } from "@/generated/prisma/enums";
import { date, idSchema, integer } from "@/modules/stammdaten/validation";

export const settingKeyInput = z.object({ propertyId: idSchema, costType: z.enum(OperatingCostType), key: z.enum(AllocationKey) });
export const occupancyInput = z.object({ leaseId: idSchema, effectiveFrom: date, persons: integer(0, 50) });
