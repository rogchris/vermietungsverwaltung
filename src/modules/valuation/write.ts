import { getDb } from "@/lib/db";
import { isDeepStrictEqual } from "node:util";
import { Prisma } from "@/generated/prisma/client";
import { z } from "zod";
import { audit, MasterDataError, writeMasterData, ensureVersion } from "@/modules/stammdaten/mutations";
import { berlinToday } from "@/modules/stammdaten/calendar";
import {
  date,
  decimal,
  idSchema,
  requiredText,
  optional,
  optionalText,
  versionSchema,
} from "@/modules/stammdaten/validation";
import { market, selectSeries, endOf, indexed, iso, type Series } from "./market";

const money = decimal(14);
export const change = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("details"),
    none: z.literal("on").optional(),
    purchaseYear: optional(
      z
        .string()
        .regex(/^\d{4}$/)
        .transform(Number)
        .pipe(z.int().min(1900).max(berlinToday().getUTCFullYear())),
    ).optional(),
    fees: optional(money),
    condition: optionalText(120),
    heating: optionalText(120),
    version: versionSchema,
  }),
  z.object({
    kind: z.literal("expense"),
    id: idSchema,
    amount: optional(money),
    rule: requiredText(120),
    previous: z.string(),
    review: z.literal("on").optional(),
  }),
  z.object({
    kind: z.literal("manual"),
    amount: money.refine((v) => new Prisma.Decimal(v).gt(0)),
    on: date.refine((d) => d <= berlinToday()),
    source: requiredText(160),
    id: idSchema.optional(),
  }),
  z.object({ kind: z.literal("withdraw"), id: idSchema, confirm: z.literal("on") }),
  z.object({ kind: z.literal("refresh") }),
]);
export type Change = z.output<typeof change>;
export async function revise(actor: string, propertyId: string, input: Change) {
  const { all, warning } = input.kind === "refresh" ? await market(true) : await market(false, undefined, getDb());
  return writeMasterData(async (tx) => applyRevision(tx, actor, propertyId, input, all, warning));
}
export async function applyRevision(
  tx: Prisma.TransactionClient,
  actor: string,
  propertyId: string,
  input: Change,
  all: Series[],
  warning = "",
): Promise<string> {
  const p = await tx.property.findFirstOrThrow({ where: { id: propertyId, archivedAt: null } });
  const log = (target: string, id: string) => audit(tx, actor, "valuation." + input.kind, target, id);
  if (input.kind === "details") {
    ensureVersion(
      await tx.property.updateMany({
        where: { id: propertyId, version: input.version },
        data: {
          noInvestmentsConfirmed: !!input.none,
          purchaseYear: input.purchaseYear,
          purchaseFees: input.fees,
          buildingCondition: input.condition,
          heatingType: input.heating,
          version: { increment: 1 },
        },
      }),
    );
    await log("Property", propertyId);
    return applyRevision(tx, actor, propertyId, { kind: "refresh" }, all, warning);
  }
  if (input.kind === "expense") {
    const row = await tx.expense.findFirstOrThrow({
      where: { id: input.id, propertyId, voidedOn: null },
      include: { decisions: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    if ((row.decisions[0]?.id ?? "") !== input.previous || (input.amount && row.amount.lt(input.amount)))
      throw new MasterDataError("Anteil oder Version ungültig.");
    const decision = await tx.investmentDecision.create({
      data: {
        expenseId: row.id,
        actor,
        amount: input.review ? null : input.amount,
        proposed: input.review ? input.amount : null,
        rule: input.rule,
      },
    });
    await log("InvestmentDecision", decision.id);
    return "";
  }
  const history = await tx.valuation.findMany({
    where: { propertyId },
    orderBy: [{ on: "asc" }, { createdAt: "desc" }],
  });
  const valid = history.filter((v) => !v.retired);
  const manual = valid.filter((v) => v.manual);
  if (manual.some((v) => p.purchaseDate && v.on < p.purchaseDate))
    throw new MasterDataError("Kaufdatum liegt nach einer bestätigten Bewertung.");
  const dates = new Map<number, Date>();
  const retire = async (id: string, retired: string) => {
    ensureVersion(await tx.valuation.updateMany({ where: { id, retired: null }, data: { retired } }));
    await log("Valuation", id);
  };
  if (input.kind !== "refresh") {
    const prior = manual.find((v) => v.id === input.id);
    if (input.id && !prior) throw new MasterDataError("Bewertung bereits geändert.");
    if (prior) {
      await retire(prior.id, input.kind === "withdraw" ? "WITHDRAWN" : "REPLACED");
      manual.splice(manual.indexOf(prior), 1);
    }
    if (input.kind === "manual") {
      if (manual.some((v) => +v.on === +input.on) || (p.purchaseDate && input.on < p.purchaseDate))
        throw new MasterDataError("Stichtag bereits belegt oder vor Erwerb.");
      const same = valid.find((v) => !v.manual && +v.on === +input.on);
      if (same) await retire(same.id, "REPLACED");
      const row = await tx.valuation.create({
        data: { propertyId, on: input.on, amount: input.amount, source: input.source, manual: true },
      });
      manual.push(row);
      await log("Valuation", row.id);
    }
  }
  manual.sort((a, b) => +a.on - +b.on);
  const purchaseBasis = p.purchaseDate ?? p.purchaseYear;
  const basisKey = (on: Date | number) => (typeof on === "number" ? String(on) : iso(on));
  const basis = (on: Date) =>
    manual.findLast((v) => v.on <= on) ??
    (purchaseBasis &&
    p.purchasePrice?.gt(0) &&
    (typeof purchaseBasis === "number" ? on.getUTCFullYear() > purchaseBasis : purchaseBasis <= on)
      ? { id: null, amount: p.purchasePrice, on: purchaseBasis }
      : null);
  // Retain the exact source points for historical recomputation, even after cache expiry.
  const stored: Series[] = [];
  for (const v of history) {
    if (v.manual || manual.some((m) => +m.on === +v.on)) continue;
    const proof = v.evidence as {
      series?: Series;
      base?: string;
      amount?: string;
      type?: string;
      postalCode?: string;
      state?: string;
    } | null;
    if (proof?.series && proof.type === p.type && proof.postalCode === p.postalCode && proof.state === p.state)
      stored.push(proof.series);
    if (v.retired && (v.retired !== "INVALID" || valid.some((x) => +x.on === +v.on))) continue;
    const base = basis(v.on);
    if (
      !v.retired &&
      base &&
      base.id === v.basisId &&
      proof?.base === basisKey(base.on) &&
      proof.amount === base.amount.toString() &&
      proof.type === p.type &&
      proof.postalCode === p.postalCode &&
      proof.state === p.state
    )
      continue;
    dates.set(+v.on, v.on);
  }
  const latest = basis(berlinToday());
  const match = latest && selectSeries(all, p, latest.on);
  if (input.kind === "refresh" && match) {
    const d = endOf(match.last.period);
    dates.set(+d, d);
  }
  let missing = false;
  for (const on of dates.values()) {
    const base = basis(on);
    const old = valid.find((v) => !v.manual && +v.on === +on);
    const hit =
      base &&
      selectSeries(
        input.kind === "refresh" ? [...all, ...stored] : [...stored.toReversed(), ...all],
        p,
        base.on,
        on,
        true,
      );
    if (!base || !hit) {
      if (old) await retire(old.id, "INVALID");
      missing = true;
      continue;
    }
    const s = hit.series;
    const evidence = {
      base: basisKey(base.on),
      amount: base.amount.toString(),
      type: p.type,
      postalCode: p.postalCode,
      state: p.state,
      scope: hit.scope,
      series: { ...s, points: [...hit.basisPoints, hit.last] },
    };
    const amount = indexed(base.amount, hit.baseIndex, hit.last.value);
    if (old && old.basisId === base.id && old.amount.equals(amount) && isDeepStrictEqual(old.evidence, evidence))
      continue;
    if (old) await retire(old.id, "REPLACED");
    const row = await tx.valuation.create({
      data: { propertyId, on, amount, source: hit.source, basisId: base.id, manual: false, evidence },
    });
    await log("Valuation", row.id);
  }
  return (
    warning ||
    (missing
      ? "Historische Indexdaten fehlen."
      : input.kind === "refresh" && !match
        ? "Keine geeigneten neueren Indexdaten verfügbar."
        : "")
  );
}
