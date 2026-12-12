import { Prisma } from "@/generated/prisma/client";
import type { OperatingCostType } from "@/generated/prisma/enums";
import { operatingCostTypes } from "@/modules/finance/presentation";
import type { DraftInput } from "./calculation";

type CostType = OperatingCostType | null;
const zero = new Prisma.Decimal(0);

export function compareAnnualCosts(
  expenses: DraftInput["expenses"],
  priorTotals: ReadonlyMap<CostType, Prisma.Decimal>,
) {
  const currentTotals = new Map<CostType, Prisma.Decimal>();
  for (const { costType, amount } of expenses) {
    currentTotals.set(costType, (currentTotals.get(costType) ?? zero).plus(amount));
  }

  return [...Object.keys(operatingCostTypes) as OperatingCostType[], null]
    .filter((type) => currentTotals.has(type) || priorTotals.has(type))
    .map((type) => {
      const current = currentTotals.get(type) ?? null;
      const previous = priorTotals.get(type) ?? null;
      return {
        label: type ? operatingCostTypes[type] : "Ohne Kostenart",
        current,
        previous,
        difference: priorTotals.size ? (current ?? zero).minus(previous ?? zero) : null,
      };
    });
}
