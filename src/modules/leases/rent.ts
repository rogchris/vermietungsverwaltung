import { Prisma } from "@/generated/prisma/client";

export function totalRent(condition: { baseRent: Prisma.Decimal; operatingCosts: Prisma.Decimal | null; heatingCosts: Prisma.Decimal | null }) {
  if (condition.operatingCosts === null || condition.heatingCosts === null) return condition.baseRent;
  return condition.baseRent.plus(condition.operatingCosts).plus(condition.heatingCosts);
}
