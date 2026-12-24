import { it, expect, vi } from "vitest";
import { z } from "zod";
import { Prisma } from "../../src/generated/prisma/client";
import { provider } from "../../src/modules/ai/provider";
import { analysisSchema } from "../../src/modules/valuation/analysis";
import { holdingPeriod, portfolio, rents, stale } from "../../src/modules/valuation/finance";
import { series, selectSeries, parseEurostat, indexed } from "../../src/modules/valuation/market";
import { change } from "../../src/modules/valuation/write";
const D = Prisma.Decimal;
const first = new Date("2024-01-01");
const general = series.parse({
  source: "Synthetisch",
  url: "https://example.org",
  updated: "2025-01-01",
  points: [
    { period: "2024-Q1", value: 100 },
    { period: "2024-Q4", value: 110 },
  ],
});
const location = { type: "CONDOMINIUM" as const, postalCode: "00000", state: "HE" };
it("prüft Eignung vor geografischer Priorität und setzt keine Ersatzwerte ein", () => {
  for (const type of ["MULTI_FAMILY", "MIXED_USE", "OTHER"] as const)
    expect(selectSeries([general], { ...location, type }, first)).toBeUndefined();
  const special = { ...general, type: location.type };
  const regional = { ...special, prefix: "000" };
  expect(selectSeries([general, special, { ...special, state: "HE" }, regional], location, first)?.scope).toBe(
    "Regional",
  );
  expect(selectSeries([general, { ...regional, prefix: "123" }], location, first)?.scope).toMatch(/Allgemeiner/);
  expect(selectSeries([general], location, new Date("2023-01-01"))).toBeUndefined();
  expect(indexed(new D("100.05"), 100, 110).toFixed(2)).toBe("110.06");
  expect(() => parseEurostat({ value: [123] })).toThrow();
});
it("prüft Alter ab dem Jahrestag und am Schalttag", () => {
  expect(stale(first, new Date("2024-12-31"))).toBe(false);
  expect(stale(first, new Date("2025-01-01"))).toBe(true);
  expect(stale(new Date("2024-02-29"), new Date("2025-02-28"))).toBe(true);
});
it("bildet pro Verhältniszahl die identische Auswahl und teilt Summen", () => {
  const x = {
    price: new D(300000),
    value: new D(450000),
    rent: new D(24000),
    past: null,
    issues: [],
    status: "Aktuell",
  };
  const result = portfolio([
    x,
    { ...x, price: null, value: new D(320000), rent: new D(18000), status: "Veraltet" },
    { ...x, value: new D(250000), price: new D(200000), rent: null },
  ]);
  expect(result.Wertentwicklung).toContain("40,00 %");
  expect(result["Bruttorendite Marktwert"]).toBe("5,45 % · 2 von 3");
  expect(result["Bruttorendite Kaufpreis"]).toBe("8,00 % · 1 von 3");
  expect(portfolio([{ ...x, value: null, price: new D(0) }])["Bruttorendite Kaufpreis"]).toContain("Nicht berechenbar");
  expect(portfolio([{ ...x, value: null }])).not.toHaveProperty("Portfoliowert");
});
it("trennt Sollmiete und Hochrechnung, Leerstand und fehlende Konditionen", () => {
  const term = {
    id: "t",
    effectiveFrom: first,
    baseRent: new D(800),
    operatingCosts: new D(200),
    heatingCosts: new D(100),
  };
  const lease = {
    id: "l",
    startsOn: first,
    endsOn: null,
    dueDay: 3,
    terms: [term, { ...term, effectiveFrom: new Date("2024-07-01"), baseRent: new D(1000) }],
  };
  const p = { purchaseDate: null, units: [{ id: "u", status: "RENTED" as const, leases: [lease] }] };
  const day = new Date("2024-12-31");
  expect(rents(p, day).past?.toNumber()).toBe(10800);
  expect(rents(p, day).rent?.toNumber()).toBe(12000);
  lease.terms = [];
  expect(rents(p, day).rent).toBeNull();
  expect(rents({ ...p, units: [{ id: "v", status: "VACANT", leases: [] }] }, day).rent?.toNumber()).toBe(0);
});
it("weist ungültige Korrekturen und fehlende Rücknahmebestätigung ab", () => {
  expect(change.safeParse({ kind: "manual", amount: "0", on: "2024-01-01", source: "Test" }).success).toBe(false);
  expect(change.safeParse({ kind: "withdraw", id: crypto.randomUUID() }).success).toBe(false);
});
const config = { AI_ENABLED: "true", AI_API_KEY: "fake", AI_MODEL: "test" };
it("bleibt ohne Freigabe und Schlüssel deaktiviert", () => {
  expect(provider({ ...config, AI_ENABLED: "false" })).toBeNull();
  expect(provider({ ...config, AI_API_KEY: "" })).toBeNull();
  expect(provider({ ...config, AI_BASE_URL: "https://example.org" })).toBeNull();
});
it("validiert strukturierte Antworten, Verbrauch und Fehler ohne externe Anfragen", async () => {
  const mock = vi
    .fn()
    .mockResolvedValueOnce(
      Response.json({
        choices: [{ message: { content: '{"zusammenfassung":"Test","hinweise":[]}' } }],
        usage: { prompt_tokens: 2 },
      }),
    )
    .mockResolvedValueOnce(Response.json({ choices: [{ message: { content: '{"wert":123}' } }] }))
    .mockResolvedValueOnce(new Response("", { status: 429 }))
    .mockRejectedValueOnce(Error());
  const ai = provider(config, mock)!;
  expect(await ai.generate("test", analysisSchema, "json")).toMatchObject({ status: "ok", usage: { input: 2 } });
  expect((await ai.generate("test", analysisSchema, "json")).status).toBe("invalid");
  expect((await ai.generate("test", z.string(), "text")).status).toBe("limited");
  expect((await ai.generate("test", z.string(), "text")).status).toBe("unavailable");
});
it("bricht langsame Anfragen ab", async () => {
  const ai = provider(
    { ...config, AI_TIMEOUT_MS: "500" },
    async (_, init) => new Promise((_, reject) => init?.signal?.addEventListener("abort", () => reject(Error()))),
  )!;
  expect((await ai.generate("test", z.string(), "text")).status).toBe("timeout");
});

it("verwendet bei bekanntem Kaufjahr vier vollständige Basisquartale", () => {
  const annual = series.parse({
    ...general,
    points: [
      { period: "2023-Q1", value: 80 },
      { period: "2023-Q2", value: 90 },
      { period: "2023-Q3", value: 100 },
      { period: "2023-Q4", value: 110 },
      { period: "2024-Q1", value: 114 },
    ],
  });
  const result = selectSeries([annual], location, 2023, new Date("2024-04-01"));
  expect(result?.baseIndex.toFixed(2)).toBe("95.00");
  expect(indexed(new D(100000), result!.baseIndex, result!.last.value).toFixed(2)).toBe("120000.00");
  expect(selectSeries([{ ...annual, points: annual.points.slice(1) }], location, 2023)).toBeUndefined();
});

it("leitet bei einem Kaufjahr eine ungefähre Haltedauer ab", () => {
  const end = new Date("2024-07-01");
  expect(holdingPeriod(end, null, 2023)).toEqual({ days: 366, approximate: true });
  expect(holdingPeriod(end, new Date("2024-06-01"), 2023)).toEqual({ days: 30, approximate: false });
  expect(holdingPeriod(end, null, 2024)).toBeNull();
});
