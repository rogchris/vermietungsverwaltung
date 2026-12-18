import { createHash } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/lib/db";
import { Prisma, type Property } from "@/generated/prisma/client";
import { PropertyType } from "@/generated/prisma/enums";
import { berlinToday } from "@/modules/stammdaten/calendar";

export const iso = (d: Date) => d.toISOString().slice(0, 10);
const quarter = (d: Date) => d.getUTCFullYear() + "-Q" + (1 + Math.floor(d.getUTCMonth() / 3));
const point = z.object({
  period: z.string().regex(/^\d{4}-Q[1-4]$/),
  value: z.number().positive().max(100000),
  provisional: z.boolean().default(false),
});
export const series = z
  .object({
    source: z.string().min(1).max(300),
    url: z.url({ protocol: /^https$/ }),
    updated: z.iso.date(),
    points: z.array(point).min(1).max(600),
    type: z.enum(PropertyType).optional(),
    prefix: z
      .string()
      .regex(/^\d{1,5}$/)
      .optional(),
    state: z.string().min(1).optional(),
  })
  .refine((s) => new Set(s.points.map((p) => p.period)).size === s.points.length);
export type Series = z.infer<typeof series>;
export type MarketProvider = { key: string; load: () => Promise<Series[]> };
const url =
  "https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hpi_q?geo=DE&lang=en&purchase=TOTAL&unit=I25_Q";
export function parseEurostat(input: unknown) {
  const dim = (key: string) =>
    z
      .object({ category: z.object({ index: z.record(z.string(), z.number()) }) })
      .refine((x) => x.category.index[key] === 0);
  const d = z
    .object({
      id: z.array(z.string()),
      size: z.array(z.number()),
      updated: z.string(),
      dimension: z.object({
        geo: dim("DE"),
        unit: dim("I25_Q"),
        purchase: dim("TOTAL"),
        freq: dim("Q"),
        time: z.object({ category: z.object({ index: z.record(point.shape.period, z.int().nonnegative()) }) }),
      }),
      value: z.record(z.string(), z.number()),
      status: z.record(z.string(), z.string()).optional(),
    })
    .parse(input);
  if (d.id.join() !== "freq,purchase,unit,geo,time" || d.size.slice(0, 4).some((n) => n !== 1))
    throw Error("Indexformat");
  return series.parse({
    source: "Eurostat · Destatis HPI DE 2025=100 · bundesweit, eingeschränkte Genauigkeit",
    url,
    updated: d.updated.slice(0, 10),
    points: Object.entries(d.dimension.time.category.index)
      .filter(([, i]) => d.value[i] != null)
      .map(([period, i]) => ({ period, value: d.value[i], provisional: d.status?.[i]?.includes("p") })),
  });
}
export const eurostat: MarketProvider = {
  key: "prc_hpi_q_DE_TOTAL_I25_Q",
  async load() {
    const r = await fetch(url, { signal: AbortSignal.timeout(6000), cache: "no-store", redirect: "error" });
    if (!r.ok) throw Error("Indexabruf");
    return [parseEurostat(await r.json())];
  },
};
async function cachedSeries(force: boolean, provider: MarketProvider, tx?: Prisma.TransactionClient) {
  const db = tx ?? getDb(),
    where = { key: provider.key };
  const cached = await db.priceCache.findUnique({ where });
  let data = cached?.data,
    warning = "";
  if (
    !tx &&
    !((provider === eurostat || provider.key.startsWith("regional:")) && process.env.VALUATION_OFFLINE === "true") &&
    (force || !cached || Date.now() - cached.fetchedAt.getTime() >= 86400000)
  ) {
    try {
      const values = z
        .array(series)
        .min(1)
        .parse(await provider.load());
      const update = { data: values, fetchedAt: new Date() };
      await db.priceCache.upsert({ where, create: { ...where, ...update }, update });
      data = values;
    } catch {
      warning = "Marktdatenabruf fehlgeschlagen. Nur bereits verfügbare Daten werden verwendet.";
    }
  }
  return { all: z.array(series).parse(data ?? []), warning };
}

// Only explicitly reviewed regional feeds may supply a building-specific series.
// Match locally. No address or property identifiers leave this application.
const feed = z.object({
  url: z.url({ protocol: /^https$/ }),
  type: z.enum(PropertyType),
  prefix: series.shape.prefix,
  state: series.shape.state,
  source: z.string().min(1).max(300),
});
function regionalProvider(config: z.infer<typeof feed>): MarketProvider {
  return {
    key: "regional:" + createHash("sha256").update(JSON.stringify(config)).digest("hex"),
    async load() {
      const response = await fetch(config.url, {
        signal: AbortSignal.timeout(6000),
        cache: "no-store",
        redirect: "error",
      });
      if (!response.ok) throw Error("Regionaler Index");
      const { updated, points } = z
        .object({ updated: series.shape.updated, points: series.shape.points })
        .parse(await response.json());
      return [series.parse({ ...config, updated, points })];
    },
  };
}
export async function market(force = false, provider = eurostat, tx?: Prisma.TransactionClient) {
  const nationalRequest = cachedSeries(force, provider, tx);
  let warning = "";
  let regional: Series[] = [];
  try {
    regional = z
      .array(series)
      .parse(JSON.parse(process.env.VALUATION_SERIES ?? "[]"))
      .filter((s) => s.type);
    const feeds = z
      .array(feed)
      .max(12)
      .parse(JSON.parse(process.env.VALUATION_FEEDS ?? "[]"));
    const groups = await Promise.all(feeds.map((c) => cachedSeries(force, regionalProvider(c), tx)));
    for (const g of groups) {
      regional.push(...g.all);
      if (g.warning) warning = "Einzelne Indexquellen sind nicht erreichbar. Datenstand prüfen.";
    }
  } catch {
    warning += " Regionale Indexkonfiguration fehlerhaft.";
  }
  const national = await nationalRequest;
  return { all: [...regional, ...national.all], warning: [warning, national.warning].filter(Boolean).join(" ") };
}
type Location = Pick<Property, "type" | "postalCode" | "state">;
export function endOf(q: string) {
  return new Date(Date.UTC(+q.slice(0, 4), Number(q.at(-1)) * 3, 0));
}
export function selectSeries(all: Series[], p: Location, base: Date | number, until = berlinToday(), exact = false) {
  const rank = (s: Series) => (s.prefix ? 0 : s.state ? 1 : s.type ? 2 : 3);
  for (const s of [...all].sort((a, b) => rank(a) - rank(b) || (b.prefix?.length ?? 0) - (a.prefix?.length ?? 0))) {
    if (s.type ? s.type !== p.type : !["SINGLE_FAMILY", "CONDOMINIUM"].includes(p.type)) continue;
    if ((s.prefix && !p.postalCode.startsWith(s.prefix)) || (s.state && s.state !== p.state)) continue;
    const cutoff = typeof base === "number" ? base + "-Q4" : quarter(base);
    const basisPoints =
      typeof base === "number"
        ? s.points.filter((x) => x.period.startsWith(base + "-Q")).sort((a, b) => a.period.localeCompare(b.period))
        : s.points.filter((x) => x.period === cutoff);
    if (basisPoints.length !== (typeof base === "number" ? 4 : 1)) continue;
    const baseIndex = basisPoints
      .reduce((total, x) => total.add(x.value), new Prisma.Decimal(0))
      .div(basisPoints.length);
    const last = s.points
      .filter((x) => endOf(x.period) <= until && x.period > cutoff && (!exact || +endOf(x.period) === +until))
      .sort((a, b) => b.period.localeCompare(a.period))[0];
    if (last)
      return {
        series: s,
        first: basisPoints[0],
        basisPoints,
        baseIndex,
        last,
        source: s.source,
        url: s.url,
        updated: s.updated,
        scope: [
          "Regional",
          "Überregional · eingeschränkt",
          "Bundesweit · eingeschränkt",
          "Allgemeiner Wohnindex · eingeschränkt",
        ][rank(s)],
      };
  }
}
export const indexed = (amount: Prisma.Decimal, first: Prisma.Decimal | number, last: number) =>
  amount.mul(last).div(first).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
