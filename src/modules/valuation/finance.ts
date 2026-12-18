import { draftMonthlyRent } from "@/modules/leases/draft-rent";
import { Prisma } from "@/generated/prisma/client";
import { monthlyRent, periodBounds, zero } from "@/modules/finance/calculation";
import { displayDecimal, propertyTypes } from "@/modules/stammdaten/presentation";
import { iso, selectSeries, type Series } from "./market";
import { berlinToday } from "@/modules/stammdaten/calendar";

type Money = Prisma.Decimal;
const D = Prisma.Decimal;
const include = {
  units: {
    select: {
      id: true,
      status: true,
      features: true,
      leaseDraft: true,
      leases: {
        select: {
          id: true,
          startsOn: true,
          endsOn: true,
          dueDay: true,
          terms: {
            orderBy: { effectiveFrom: "asc" },
            select: { id: true, effectiveFrom: true, baseRent: true, operatingCosts: true, heatingCosts: true },
          },
        },
      },
    },
  },
  expenses: {
    where: { voidedOn: null },
    select: {
      id: true,
      category: true,
      amount: true,
      description: true,
      paidOn: true,
      decisions: { orderBy: { createdAt: "desc" } },
    },
  },
  valuations: { orderBy: [{ on: "asc" }, { createdAt: "asc" }] },
} satisfies Prisma.PropertyInclude;
export type Building = Prisma.PropertyGetPayload<{ include: typeof include }>;
export const eur = (v?: Money | null) => (v == null ? "Nicht berechenbar" : displayDecimal(v, "€"));
const percent = (v?: Money | null) => (v == null ? "Nicht berechenbar" : displayDecimal(v, "%"));
const ratio = (a: Money, b: Money) => (b.gt(0) ? a.times(100).div(b) : null);
const sum = (values: Money[]) => values.reduce((a, b) => a.add(b), zero);
const yearBefore = (day: Date) =>
  new Date(
    Date.UTC(
      day.getUTCFullYear() - 1,
      day.getUTCMonth(),
      Math.min(day.getUTCDate(), new Date(Date.UTC(day.getUTCFullYear() - 1, day.getUTCMonth() + 1, 0)).getUTCDate()),
    ),
  );
export function stale(on: Date, today: Date) {
  const anniversary = new Date(on);
  anniversary.setUTCFullYear(on.getUTCFullYear() + 1);
  if (anniversary.getUTCMonth() !== on.getUTCMonth()) anniversary.setUTCDate(0);
  return anniversary <= today;
}
export function rents(p: Pick<Building, "purchaseDate"> & { units: Pick<Building["units"][number], "id" | "status" | "leases">[] }, today: Date) {
  const first = new Date(+yearBefore(today) + 86400000);
  let current = zero,
    historical = zero;
  let missing = true,
    gap = !!p.purchaseDate && p.purchaseDate > first;
  const units = p.units.filter((u) => u.status !== "ARCHIVED");
  if (units.length) missing = false;
  for (const unit of p.units) {
    const active = unit.leases.find((l) => l.startsOn <= today && (!l.endsOn || l.endsOn >= today));
    const term = active?.terms.findLast((t) => t.effectiveFrom <= today);
    if (term) current = current.add(term.baseRent);
    else if (active || unit.status !== "VACANT") missing = true;
    if (!unit.leases.length && unit.status !== "VACANT") gap = true;
    for (const l of unit.leases) {
      const startsOn = l.startsOn < first ? first : l.startsOn;
      const endsOn = !l.endsOn || l.endsOn > today ? today : l.endsOn;
      if (startsOn > endsOn) continue;
      for (let d = periodBounds(startsOn).start; d <= endsOn; d = periodBounds(d).end) {
        const rent = monthlyRent({ ...l, startsOn, endsOn }, d);
        if (!rent) gap = true;
        else historical = historical.add(rent.baseRent);
      }
    }
  }
  return { rent: missing ? null : current.mul(12), past: gap || !units.length ? null : historical };
}
export function provisionalRent(p: Pick<Building, "units">, today: Date) {
  let total = zero;
  let usesDraft = false;
  for (const unit of p.units) {
    if (unit.status === "ARCHIVED") continue;
    const active = unit.leases.find((lease) => lease.startsOn <= today && (!lease.endsOn || lease.endsOn >= today));
    if (active) {
      const term = active.terms.findLast((condition) => condition.effectiveFrom <= today);
      if (!term) return null;
      total = total.plus(term.baseRent);
      continue;
    }
    if (unit.status === "VACANT") continue;
    if (unit.status === "UNRENTABLE" && /^selbst genutzt(?:[.!;\s]|$)/iu.test(unit.features.trim())) continue;
    if (unit.status !== "RENTED" || unit.leases.length) return null;
    const draftRent = draftMonthlyRent(unit.leaseDraft, iso(today));
    if (draftRent == null) return null;
    total = total.plus(draftRent);
    usesDraft = true;
  }
  return usesDraft ? total.mul(12) : null;
}

export function classify(e: Building["expenses"][number]) {
  const last = e.decisions[0];
  if (last) return { amount: last.amount, rule: last.rule, origin: "Manuell", confirmed: last.amount != null };
  return {
    amount: e.category === "OTHER" ? null : e.category === "MODERNIZATION" ? e.amount : zero,
    rule: e.category,
    origin: "Kostenart",
    confirmed: false,
  };
}
export function holdingPeriod(on: Date, purchaseDate: Date | null, purchaseYear: number | null) {
  // Midyear is a calculation convention for the approximate rate only.
  if (!purchaseDate && (purchaseYear == null || on.getUTCFullYear() <= purchaseYear)) return null;
  const from = purchaseDate ?? new Date(Date.UTC(purchaseYear!, 6, 1));
  const days = (+on - +from) / 86_400_000;
  return days > 0 ? { days, approximate: !purchaseDate } : null;
}

export function evaluate(p: Building, all: Series[], today: Date) {
  const valid = p.valuations.filter((v) => !v.retired && v.on <= today);
  const current = valid.at(-1),
    manual = valid.findLast((v) => v.manual);
  const value = current?.amount ?? null,
    price = p.purchasePrice;
  const base = manual?.on ?? p.purchaseDate ?? p.purchaseYear;
  const newer = base && (manual || price?.gt(0)) ? selectSeries(all, p, base, today) : undefined;
  const status = !current ? "Unbewertet" : stale(current.on, today) ? "Veraltet" : "Aktuell";
  const { rent, past } = rents(p, today);
  const draftRent = rent == null ? provisionalRent(p, today) : null;
  const costs = p.expenses.filter((e) => e.paidOn <= today && (!p.purchaseDate || e.paidOn >= p.purchaseDate));
  const shares = costs.map(classify);
  const pending = shares.filter((x) => x.amount == null).length;
  const unknown = !costs.length && !p.noInvestmentsConfirmed;
  const proposals = costs.flatMap((e) => (e.decisions[0]?.proposed ? [e.decisions[0].proposed] : []));
  const invested = sum(shares.flatMap((x) => (x.amount ? [x.amount] : [])));
  const total = price && p.purchaseFees ? price.add(p.purchaseFees) : null;
  const change = value && price ? value.sub(price) : null;
  const holding = current ? holdingPeriod(current.on, p.purchaseDate, p.purchaseYear) : null;
  const cagr =
    value && price?.gt(0) && holding ? value.div(price).pow(new D("365.2425").div(holding.days)).minus(1).mul(100) : null;
  const failed = p.valuations.some((v) => v.retired === "INVALID" && !valid.some((w) => +w.on === +v.on));
  const issues = [
    !newer && !current && "Keine geeignete Indexfortschreibung möglich",
    unknown && "Investitionsangaben fehlen",
    !price && "Kaufpreis fehlt",
    !p.purchaseDate && !p.purchaseYear && "Kaufdatum oder Kaufjahr fehlt",
    !p.purchaseFees && "Kaufnebenkosten fehlen",
    !rent && "Mietangaben unvollständig",
    !past && "Miethistorie unvollständig",
    !value && "Keine gültige Bewertung",
    status === "Veraltet" && "Bewertung veraltet",
    failed && "Historische Indexdaten fehlen",
    pending > 0 && pending + " ungeklärte Investitionsanteile",
    !p.builtYear && "Baujahr fehlt",
    !p.heatingType && "Heizung fehlt",
    !p.buildingCondition && "Zustand fehlt",
    !p.landArea && p.type !== "CONDOMINIUM" && "Grundstücksfläche fehlt",
  ].filter((x): x is string => typeof x === "string");
  const proof = current?.evidence as { series: Series; scope: string } | null | undefined;
  const history = valid.map((v) => ({
    id: v.id,
    date: iso(v.on),
    amount: v.amount.toFixed(2),
    source: v.source,
    method: v.manual ? "Manuell" : "Index",
  }));
  const rows: Record<string, string> = {
    Marktwert: eur(value),
    Bewertung:
      status +
      (newer &&
      (!current ||
        newer.last.period > isoQuarter(current.on) ||
        (!current.manual &&
          newer.last.period === isoQuarter(current.on) &&
          proof &&
          newer.updated > proof.series.updated))
        ? " · Aktualisierung verfügbar"
        : ""),
    Stichtag: current ? iso(current.on) : "–",
    "Methode / Quelle": current ? (current.manual ? "Manuell · " : "Indexfortschreibung · ") + current.source : "–",
    Indexstand: proof
      ? proof.series.updated +
        " · " +
        proof.series.points.at(-1)?.period +
        " · " +
        proof.scope +
        (proof.series.points.some((x) => x.provisional) ? " · vorläufig" : "")
      : "–",
    ...(proof
      ? {
          Berechnungsgrundlage:
            (proof.series.points.length === 5 ? "Basis: Jahresmittel aus vier Quartalen · " : "") +
            proof.series.points
              .map((x) => x.period + " = " + x.value.toLocaleString("de-DE", { maximumFractionDigits: 8 }))
              .join(" → "),
          Quellenlink: proof.series.url,
        }
      : {}),
    Kaufpreis: eur(price),
    Kaufdatum: p.purchaseDate
      ? iso(p.purchaseDate)
      : p.purchaseYear
        ? String(p.purchaseYear) + " (nur Jahr bekannt)"
        : "–",
    Kaufnebenkosten: eur(p.purchaseFees),
    Anschaffungskosten: eur(total),
    Wertzuwachs: eur(change),
    Wertentwicklung: percent(change && price ? ratio(change, price) : null),
    CAGR: percent(cagr) + (cagr && holding?.approximate ? " · ca. (Kaufjahr, Jahresmitte)" : ""),
    Investitionen: eur(unknown ? null : invested) + (pending ? " · vorläufig" : ""),
    "Bereinigter Wertzuwachs":
      eur(!unknown && value && total ? value.minus(total).minus(invested) : null) + (pending ? " · vorläufig" : ""),
    "Unbestätigte Anteile": pending
      ? pending +
        " offen · " +
        (proposals.length
          ? eur(sum(proposals)) + " vorgeschlagen (" + proposals.length + " von " + pending + ")"
          : "Betrag unbekannt")
      : "Keine offenen Zuordnungen",
    Jahresnettokaltmiete: eur(rent),
    ...(draftRent == null ? {} : {
      "Jahresnettokaltmiete · vorläufig": eur(draftRent),
      "Bruttorendite Kaufpreis · vorläufig": percent(price ? ratio(draftRent, price) : null),
      "Bruttorendite Marktwert · vorläufig": percent(value ? ratio(draftRent, value) : null),
      "Grundlage der vorläufigen Rendite": "Bekannte Entwurfs- und Vertragsmieten zum Auswertungstag × 12. Offene Vertragsangaben bitte prüfen.",
    }),
    "Jahressollmiete (12 Monate)": eur(past),
    "Bruttorendite Kaufpreis": percent(rent && price ? ratio(rent, price) : null),
    "Bruttorendite Marktwert": percent(rent && value ? ratio(rent, value) : null),
  };
  for (const [category, label] of Object.entries({
    MAINTENANCE: "Instandhaltung / Reparatur",
    FINANCING: "Finanzierung",
    OPERATING: "Betriebskosten",
    INSURANCE: "Versicherung",
    MANAGEMENT: "Verwaltung",
    OTHER: "Sonstige",
    MODERNIZATION: "Nicht investiver Anteil",
  })) {
    const entries = costs.filter((e) => e.category === category && classify(e).amount != null);
    if (entries.length) rows[label] = eur(sum(entries.map((e) => e.amount.sub(classify(e).amount!))));
  }
  return {
    value,
    price,
    rent,
    draftRent,
    past,
    status,
    issues,
    rows,
    history,
    name: p.name,
    details: [
      p.street + " " + p.houseNumber,
      p.postalCode + " " + p.city,
      propertyTypes[p.type],
      "Baujahr " + (p.builtYear ?? "–"),
      "Wohnfläche " + displayDecimal(p.livingArea, "m²"),
      "Grundstück " + displayDecimal(p.landArea, "m²"),
      p.buildingCondition,
      p.heatingType,
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
const isoQuarter = (d: Date) => d.getUTCFullYear() + "-Q" + (1 + Math.floor(d.getUTCMonth() / 3));
type Entry = ReturnType<typeof evaluate>;
export function portfolio(items: (Pick<Entry, "price" | "rent" | "past" | "value" | "status" | "issues"> & Partial<Pick<Entry, "draftRent">>)[]) {
  const rows: Record<string, string> = {};
  const n = items.length,
    valued = items.filter((x) => x.value),
    old = valued.filter((x) => x.status === "Veraltet").length;
  const fallback = valued.some((x) => x.issues.includes("Historische Indexdaten fehlen"));
  rows["Abdeckung"] =
    valued.length +
    " bewertet · " +
    (n - valued.length) +
    " unbewertet · " +
    old +
    " veraltet" +
    (old || fallback ? " · teilweise veraltet" : "");
  const coverage = (count: number) => " · " + count + " von " + n;
  const total = (key: "value" | "rent" | "past", label: string) => {
    const values = items.flatMap((x) => (x[key] ? [x[key]] : []));
    rows[label] = eur(values.length ? sum(values) : null) + coverage(values.length);
  };
  total("rent", "Jahresnettokaltmiete");
  total("past", "Jahressollmiete (12 Monate)");
  for (const [key, label] of [
    ["price", "Kaufpreis"],
    ["value", "Marktwert"],
  ] as const) {
    if (key === "value" && !valued.length) continue;
    const group = items.filter((x) => x.rent && x[key]);
    rows["Bruttorendite " + label] =
      percent(ratio(sum(group.map((x) => x.rent!)), sum(group.map((x) => x[key]!)))) + coverage(group.length);
    const provisional = items.flatMap((item) => {
      const rent = item.rent ?? item.draftRent;
      const base = item[key];
      return rent != null && base?.gt(0) ? [{ rent, base, draft: item.rent == null }] : [];
    });
    if (provisional.some((item) => item.draft)) {
      rows["Bruttorendite " + label + " · vorläufig"] =
        percent(ratio(sum(provisional.map((item) => item.rent)), sum(provisional.map((item) => item.base)))) +
        coverage(provisional.length) + " · inklusive Entwürfen";
    }
  }
  if (valued.length) {
    total("value", valued.length < n ? "Teilportfoliowert" : "Portfoliowert");
    const group = valued.filter((x) => x.price);
    const price = sum(group.map((x) => x.price!)),
      gain = sum(group.map((x) => x.value!)).sub(price);
    rows.Wertentwicklung =
      (group.length ? eur(gain) + " / " + percent(ratio(gain, price)) : "Nicht berechenbar") + coverage(group.length);
  }
  rows["Datenqualität"] = items.filter((x) => x.issues.length === 0).length + " von " + n + " ohne Prüfhinweise";
  return rows;
}
// A constant cohort prevents additions to the portfolio from looking like appreciation.
export function portfolioHistory(items: Pick<Entry, "history">[]) {
  const sets = items.map((x) => x.history).filter((h) => h.length);
  if (!sets.length) return [];
  const dates = [...new Set(sets.flatMap((h) => h.map((v) => v.date)))].sort();
  return dates.flatMap((date) => {
    const latest = sets.flatMap((h) => h.findLast((v) => v.date <= date) ?? []);
    if (latest.length !== sets.length) return [];
    return [
      {
        date,
        id: date,
        amount: sum(latest.map((x) => new D(x.amount))).toFixed(2),
        method: "Stand",
        source: sets.length + " Immobilien · letzter gültiger Wert je Objekt",
      },
    ];
  });
}
export async function collect(tx: Prisma.TransactionClient, id: string | null, all: Series[], today = berlinToday()) {
  const properties = await tx.property.findMany({
    where: id ? { id } : { archivedAt: null },
    include,
    orderBy: { id: "asc" },
  });
  const items = properties.map((p) => evaluate(p, all, today));
  return { properties, items, summary: portfolio(items), timeline: portfolioHistory(items), date: iso(today) };
}
