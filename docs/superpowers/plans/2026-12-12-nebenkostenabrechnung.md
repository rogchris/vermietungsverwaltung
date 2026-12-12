# Nebenkostenabrechnung – Umsetzungsplan

> **Für ausführende Agenten:** Erforderliche Zusatz-Skill: superpowers:subagent-driven-development oder superpowers:executing-plans, um den Plan Aufgabe für Aufgabe umzusetzen. Die Schritte sind als Checkboxen (`- [ ]`) geführt.

**Ziel:** Je Objekt und Kalenderjahr eine Betriebskostenabrechnung je Mietverhältnis berechnen, festschreiben, als PDF liefern und das Ergebnis buchen. Korrekturen laufen über Storno.

**Architektur:**
- Eine reine Berechnungsfunktion (`src/modules/settlement/calculation.ts`) erhält alle Grundlagen als Daten und liefert den Entwurf.
- Ein Loader liest die Grundlagen in einer RepeatableRead-Transaktion.
- Festschreiben speichert den Entwurf als Snapshot (`Settlement`, `SettlementStatement`, `SettlementLine`). Nachzahlungen werden als `RentReceivable` der Art `SETTLEMENT` gebucht, Guthaben als `Payment` mit Herkunft `SETTLEMENT_CREDIT`.
- Das PDF erzeugt der bestehende Berichts-Worker aus dem Snapshot.

**Technik:** Next.js App Router (Server Components, Server Actions), Prisma 7 / PostgreSQL, Zod, `Prisma.Decimal`, Vitest, Playwright.

**Spezifikation:** `docs/superpowers/specs/2026-12-12-nebenkostenabrechnung-design.md`

## Globale Vorgaben

Diese Vorgaben gelten in jeder Aufgabe:
- Geld nur mit `Prisma.Decimal`. Keine `number`-Arithmetik für Beträge.
- Kalendertage als UTC-Mitternacht-Datum (wie `monthlyRent`). Ein Jahr läuft vom 1.1. bis zum 31.12. (Berlin).
- Positionsbeträge je Mietverhältnis werden einmal mit `ROUND_DOWN` auf zwei Stellen gerundet. Der Rest verbleibt beim Vermieter.
  - Das korrigiert die Spezifikation: HALF_UP könnte in Summe mehr als die Gesamtkosten umlegen, was das Anti-Ziel „Rundung nie zulasten des Mieters“ verletzt.
- Leerstands- und Rundungsanteile werden nie auf Mieter umgelegt.
- Schreiben nur mit Rolle `ADMIN`, in jeder Server Action erneut geprüft mit `currentSession()` und `allowsAccess(session, true)`.
- Lesen nur nach `requireAccess()`.
- Mutationen laufen in `writeMasterData(tx => …)` mit `audit(tx, actor, action, entity, id)`. Audit ohne Beträge oder Freitexte.
- Schemaänderungen nur über eine neue Migration unter `prisma/migrations/`.
- Deutsche Fachbegriffe: „Nebenkostenabrechnung“, „Kostenart“, „Verteilerschlüssel“, „Vorauszahlungen“, „Nachzahlung“, „Guthaben“.
- Die App behauptet keine Rechtssicherheit. Die Seite und das PDF tragen den Hinweis „Berechnungshilfe – bitte vor Versand prüfen.“
- Testdaten sind synthetisch. Integrationstests nutzen `tests/support/finance-fixture.ts`.

## Prüfschwerpunkte

1. **Mieterwechsel mitten im Jahr und Leerstand dazwischen:** Die Tage beider Mietverhältnisse plus die Leerstandstage ergeben exakt die Jahrestage. Der Leerstandsanteil erscheint als Vermieteranteil. *(Test in Aufgabe 3)*
2. **Schaltjahr (366 Tage):** Ein volles Mietverhältnis trägt 100 % seines Flächenanteils, nicht 366/365. *(Test in Aufgabe 3)*
3. **Konditionswechsel im Jahr von Pauschale zu Vorauszahlung:** Nur die Vorauszahlungstage werden abgerechnet. Die übrigen Tage trägt der Vermieter. *(Test in Aufgabe 3)*
4. **Doppeltes Festschreiben gleichzeitig (zwei Tabs):** Höchstens eine aktive Abrechnung je Objekt und Jahr. Der zweite Versuch bekommt eine verständliche Fehlermeldung. *(Test in Aufgabe 5)*
5. **Guthaben-Gutschrift soll auf eine Forderung eines anderen Mietverhältnisses gebucht werden:** Die Buchung wird abgelehnt. *(Test in Aufgabe 6)*

---

### Aufgabe 1: Schema und Kostenart bei Ausgaben

Diese Aufgabe ist PR 1.

**Dateien:**
- Ändern:
  - `prisma/schema.prisma`
  - `src/modules/finance/presentation.ts`
  - `src/modules/finance/validation.ts`
  - `src/modules/finance/service.ts`
  - `src/modules/finance/calculation.ts`
  - `src/modules/finance/report.ts`
  - `src/app/(stammdaten)/finanzen/page.tsx`
  - `src/app/(stammdaten)/finanzen/actions.ts`
- Neu: `prisma/migrations/20261212000100_operating_costs/migration.sql`
- Tests: `tests/unit/finance.test.ts`, `tests/integration/finance.test.ts`

**Schnittstellen:**

Bereitgestellt (vollständiges Schema für alle Folgeaufgaben):
- `enum OperatingCostType { PROPERTY_TAX WATER SEWAGE HEATING ELEVATOR STREET_CLEANING WASTE BUILDING_CLEANING GARDEN LIGHTING CHIMNEY INSURANCE CARETAKER ANTENNA_CABLE LAUNDRY OTHER }`
  - Das entspricht BetrKV § 2 Nr. 1–17. HEATING fasst Nr. 4–6 zusammen, ANTENNA_CABLE Nr. 15.
- `enum AllocationKey { AREA UNITS PERSONS DIRECT }`
- `enum PaymentOrigin { BANK SETTLEMENT_CREDIT }`
- `ReceivableKind` wird um `SETTLEMENT` erweitert.
- `ReportType` wird um `SETTLEMENT` erweitert.
- `Expense`:
  - `operatingCostType OperatingCostType?`
  - `operatingCostNote String?`
- `RentReceivable`:
  - `settlementAmount Decimal @default(0) @db.Decimal(16,2)`
  - `settlementStatementId String?`
- `Payment`:
  - `origin PaymentOrigin @default(BANK)`
  - `settlementStatementId String?`
  - `paidOutOn DateTime? @db.Date`
  - `paidOutAmount Decimal? @db.Decimal(16,2)`
- `ReportJob`: `settlementStatementId String?`
- `CostAllocationKey(id uuid, propertyId, costType OperatingCostType, key AllocationKey)` mit `@@unique([propertyId, costType])`
- `LeaseOccupancy(id uuid, leaseId, effectiveFrom Date, persons Int, createdAt)` mit `@@unique([leaseId, effectiveFrom])`
- `HeatingCharge(id uuid, leaseId, year Int, amount Decimal(16,2), documentId String?, updatedAt)` mit `@@unique([leaseId, year])`
- `Settlement(id uuid, propertyId, year Int, version Int, settledOn Date, createdAt, voidedOn Date?, voidReason String?)` mit `@@index([propertyId, year])`
  - In der Migration zusätzlich von Hand: `CREATE UNIQUE INDEX "Settlement_active_key" ON "Settlement"("propertyId","year") WHERE "voidedOn" IS NULL;`
- `SettlementStatement(id uuid, settlementId, leaseId, days Int, totalCosts, advances, result Decimal(16,2))`
- `SettlementLine(id uuid, statementId, costType OperatingCostType, label String, key AllocationKey?, totalAmount, basis String, share String, amount Decimal(16,2), position Int)`
  - `key` ist bei Heizkosten null. `basis` und `share` sind Anzeigetexte, zum Beispiel „62,50 m² × 365 Tage“ und „62,50 / 250,00 m²“.
- Labels:
  - `operatingCostTypes: Record<OperatingCostType, string>` in `presentation.ts` mit den deutschen BetrKV-Bezeichnungen.
  - `allocationKeys = { AREA: "Wohnfläche", UNITS: "Anzahl Einheiten", PERSONS: "Personen", DIRECT: "Direkt zugeordnet" }`.
- `dueAmount(row)` addiert künftig `settlementAmount`. Der Typ des Parameters bekommt `settlementAmount?: Prisma.Decimal`.
- `assignOperatingCostType(actor, { id, operatingCostType, operatingCostNote })` in `finance/service.ts`.

Bestehend und genutzt: `recordExpense`, `expenseInput`, `financeReport`.

- [ ] **Schritt 1: Unit-Tests schreiben**

```ts
it("verlangt eine Kostenart für Betriebskosten", () => {
  const base = { id: crypto.randomUUID(), propertyId: crypto.randomUUID(), unitId: "", paidOn: "2026-03-01", amount: "120", description: "Synthetisch" };
  expect(expenseInput.safeParse({ ...base, category: "OPERATING" }).success).toBe(false);
  expect(expenseInput.safeParse({ ...base, category: "OPERATING", operatingCostType: "WATER" }).success).toBe(true);
  expect(expenseInput.safeParse({ ...base, category: "OPERATING", operatingCostType: "OTHER" }).success).toBe(false); // Freitext fehlt
  expect(expenseInput.safeParse({ ...base, category: "MAINTENANCE" }).success).toBe(true);
});
it("rechnet Nachzahlungsbeträge in dueAmount ein", () => {
  expect(dueAmount({ baseRent: d("0"), operating: d("0"), heating: d("0"), settlementAmount: d("42.10") }).toFixed(2)).toBe("42.10");
});
```

- [ ] **Schritt 2:** `npm test -- finance` ausführen. Erwartet: Die Tests schlagen fehl.

- [ ] **Schritt 3: Schema und Migration**

Schema wie oben ergänzen. Dann `npx prisma migrate dev --create-only --name operating_costs` ausführen, den Teilindex von Hand anhängen und `npx prisma migrate dev` ausführen.

- [ ] **Schritt 4: Validierung, Service und Bericht**

1. `expenseInput` um `operatingCostType` (optional) und `operatingCostNote` (optional, `requiredText(160)`) erweitern. Mit `.superRefine` gilt:
   - Bei `OPERATING` ist eine Kostenart Pflicht.
   - Bei `OTHER` ist die Notiz Pflicht.
   - Bei anderen Kategorien wird die Kostenart verworfen.
2. Neues Schema `costTypeInput` mit `id`, `operatingCostType` und `operatingCostNote`, nach denselben Regeln.
3. `assignOperatingCostType` setzt die Kostenart nur, wenn die Ausgabe `category = OPERATING`, aktiv und ohne Kostenart ist. Sonst wirft sie `MasterDataError("Die Kostenart kann nur einmal für aktive Betriebskosten nachgetragen werden.")`. Audit: `expense.cost_type_assigned`.
4. In `financeReport` wird das Soll (`scheduled`) nur über `kind === "RENT"` summiert, Eingänge (`received`) nur über `origin === "BANK"`. Zusätzlich gilt: `received -= paidOutAmount` für Zahlungen mit `paidOutOn` im Zeitraum.

- [ ] **Schritt 5: Oberfläche**

1. Im Formular „Ausgabe erfassen“ kommen die Felder „Kostenart (nur Betriebskosten)“ (Auswahlliste) und „Bezeichnung bei Sonstige“ dazu.
2. In der Ausgabenliste bekommt jede Betriebskostenzeile ohne Kostenart ein `details` mit dem Formular „Kostenart nachtragen“. Es ruft eine neue Action `costTypeAction` auf, nach dem Muster von `submit`.

- [ ] **Schritt 6: Integrationstest**

Der Test `"trägt die Kostenart einmalig nach"` prüft:
- Eine Ausgabe ohne Kostenart wird per SQL-Insert über `db.expense.create` angelegt.
- Der erste Aufruf von `assignOperatingCostType` gelingt.
- Der zweite Aufruf wirft genau die Meldung oben.

- [ ] **Schritt 7:** `npm test`, `npm run typecheck`, `npm run lint` und `npm run test:integration -- finance` ausführen. Erwartet: alles grün.

- [ ] **Schritt 8: Commit**

`git commit -m "Finanzen: Kostenart für Betriebskosten und Schema der Nebenkostenabrechnung"`

---

### Aufgabe 2: Verteilerschlüssel je Objekt und Personenzahl je Mietvertrag

Diese Aufgabe ist PR 2.

**Dateien:**
- Neu:
  - `src/modules/settlement/validation.ts`
  - `src/modules/settlement/service.ts`
  - `src/app/(stammdaten)/immobilien/[id]/nebenkosten-actions.ts`
- Ändern:
  - `src/app/(stammdaten)/immobilien/[id]/page.tsx`
  - `src/app/(stammdaten)/mietvertraege/[id]/page.tsx`
  - `src/app/(stammdaten)/actions.ts`, falls Vertragsaktionen dort liegen; sonst eine eigene Datei neben der Seite.
- Tests: `tests/integration/settlement.test.ts`

**Schnittstellen:**
- Bereitgestellt:
  - `setAllocationKey(actor, { propertyId, costType, key }): Promise<void>`
    - Upsert, Audit `allocation_key.set` auf `Property`.
    - `HEATING` wird abgelehnt mit „Heizkosten werden aus der Messdienst-Abrechnung übernommen.“
  - `setOccupancy(actor, { leaseId, effectiveFrom, persons }): Promise<void>`
    - `persons` ist eine ganze Zahl von 0 bis 50.
    - `effectiveFrom` liegt nicht vor dem Vertragsbeginn.
    - Upsert auf `[leaseId, effectiveFrom]`, Audit `occupancy.set` auf `Lease`.
  - `settingKeyInput` und `occupancyInput` (Zod) in `settlement/validation.ts`.

- [ ] **Schritt 1: Integrationstests schreiben**

```ts
it("speichert Verteilerschlüssel und lehnt Heizkosten ab", async () => {
  await setAllocationKey(actor, { propertyId, costType: "WASTE", key: "PERSONS" });
  expect((await db.costAllocationKey.findUnique({ where: { propertyId_costType: { propertyId, costType: "WASTE" } } }))?.key).toBe("PERSONS");
  await expect(setAllocationKey(actor, { propertyId, costType: "HEATING", key: "AREA" })).rejects.toThrow("Heizkosten werden aus der Messdienst-Abrechnung übernommen.");
});
it("lehnt eine Personenzahl vor Vertragsbeginn ab", async () => {
  await expect(setOccupancy(actor, { leaseId, effectiveFrom: new Date("1999-12-31"), persons: 2 })).rejects.toThrow("vor Vertragsbeginn");
});
```

- [ ] **Schritt 2:** Ausführen. Erwartet: Die Tests schlagen fehl, weil die Funktionen fehlen.

- [ ] **Schritt 3: Service und Validierung umsetzen**

Die Meldung lautet „Die Personenzahl kann nicht vor Vertragsbeginn gelten.“

- [ ] **Schritt 4: Oberfläche**

1. Auf der Immobilienseite kommt ein Abschnitt „Nebenkosten“ dazu:
   - eine Tabelle Kostenart → Schlüssel; ohne Eintrag wird „Wohnfläche (Standard)“ angezeigt,
   - für Admins je Zeile eine Auswahlliste mit Speichern.
2. Auf der Mietvertragsseite kommt der Abschnitt „Personen im Haushalt“ dazu:
   - Liste mit „gültig ab“ und Anzahl,
   - für Admins ein Formular mit Datum und Anzahl.

- [ ] **Schritt 5:** Typecheck, Lint und `npm run test:integration -- settlement` ausführen. Erwartet: grün.

- [ ] **Schritt 6: Commit**

`git commit -m "Nebenkosten: Verteilerschlüssel je Objekt und Personenzahl je Mietvertrag"`

---

### Aufgabe 3: Berechnung des Entwurfs (rein, ohne Datenbank)

Diese Aufgabe gehört zu PR 3.

**Dateien:**
- Neu: `src/modules/settlement/calculation.ts`
- Test: `tests/unit/settlement.test.ts`

**Schnittstellen:**

Bereitgestellt:

```ts
export type DraftInput = {
  year: number;
  units: { id: string; label: string; livingArea: Prisma.Decimal }[];
  leases: { id: string; unitId: string; startsOn: Date; endsOn: Date | null; parties: string[];
    terms: { effectiveFrom: Date; operatingMode: ChargeMode; heatingMode: ChargeMode }[];
    occupancy: { effectiveFrom: Date; persons: number }[] }[];
  expenses: { id: string; amount: Prisma.Decimal; costType: OperatingCostType | null; note: string | null; unitId: string | null }[];
  keys: Partial<Record<OperatingCostType, AllocationKey>>;
  heating: Record<string, Prisma.Decimal>;                                // leaseId → Betrag laut Messdienst
  advances: Record<string, { operating: Prisma.Decimal; heating: Prisma.Decimal }>;
};
export type DraftLine = { costType: OperatingCostType; label: string; key: AllocationKey | null; totalAmount: Prisma.Decimal; basis: string; share: string; amount: Prisma.Decimal };
export type DraftStatement = { leaseId: string; unitId: string; parties: string[]; days: number; lines: DraftLine[];
  totalCosts: Prisma.Decimal; advances: Prisma.Decimal; result: Prisma.Decimal };
export type Draft = { year: number; daysInYear: number;
  costs: { costType: OperatingCostType; label: string; key: AllocationKey; total: Prisma.Decimal }[];
  statements: DraftStatement[]; landlordShare: Prisma.Decimal; heatingDifference: Prisma.Decimal | null;
  blockers: string[]; warnings: string[] };
export function settlementDraft(input: DraftInput): Draft;
export function settlementDeadline(year: number): Date; // 31.12. des Folgejahres
```

Regeln, die Signatur und Tests nicht von selbst festlegen:
- **Abrechnungstage eines Mietverhältnisses je Bestandteil:** die Tage im Jahr, an denen der Vertrag läuft (`endsOn` einschließlich) und die geltende Kondition für Betriebskosten (bzw. Heizkosten) `ADVANCE` ist. `days` im Statement ist die Zahl der Vertragstage im Jahr.
- **Je Kostenart außer HEATING:**
  - Summe der Ausgaben ohne `unitId` mit Schlüssel `keys[type] ?? "AREA"`.
  - Ausgaben mit `unitId` werden immer `DIRECT` dieser Einheit zugeordnet und je Einheit getrennt verteilt.
- **AREA bzw. UNITS:** Anteil = Summe × (Größe der Einheit × Abrechnungstage) / (Summe der Größen aller Einheiten × Jahrestage). Die Größe ist bei AREA `livingArea`, bei UNITS 1.
- **PERSONS:**
  - Nenner = Σ über alle Mietverhältnisse des Objekts von Personen × Vertragstage, unabhängig vom Modus.
  - Zähler = Personen × Abrechnungstage.
  - Ist der Nenner 0, entsteht der Blocker „Für ‹Kostenart› fehlen Personenzahlen.“
- **DIRECT:**
  - Mit Einheit: Anteil = Betrag × Abrechnungstage / Jahrestage für jedes Mietverhältnis dieser Einheit.
  - Ohne Einheit entsteht der Blocker „‹Kostenart› ist direkt zuzuordnen, die Ausgabe hat aber keine Einheit.“
- **HEATING:**
  - Hat das Mietverhältnis Heiz-Abrechnungstage > 0, wird eine Zeile mit `heating[leaseId]` gebildet, `key: null`, `basis: "laut Abrechnung des Messdienstes"`.
  - Fehlt der Betrag, entsteht der Blocker „Heizkosten für ‹Einheit› fehlen.“
  - `heatingDifference` = Σ der HEATING-Ausgaben − Σ der erfassten Heizbeträge, oder null, wenn beides 0 ist.
- **Weitere Blocker und Hinweise:**
  - Ausgaben mit `costType === null` erzeugen den Blocker „N Betriebskostenausgaben ohne Kostenart.“
  - `OTHER` erhält als Label die Notiz.
  - `PERSONS` braucht für jeden Tag mit Betriebskosten-`ADVANCE` eine geltende Personenzahl, sonst entsteht der Blocker „Personenzahl für ‹Einheit› fehlt.“
- **Ergebnis:**
  - Jede `amount` wird mit `toDecimalPlaces(2, ROUND_DOWN)` gerundet.
  - `result = totalCosts − advances`. `advances` = Betriebs- plus Heizkostenvorauszahlung, wobei jeder Teil nur zählt, wenn der Bestandteil Abrechnungstage > 0 hat.
  - `landlordShare` = Σ Gesamtkosten (inklusive HEATING-Ausgaben) − Σ der umgelegten Beträge.
- **Leerer Entwurf:** Ohne Mietverhältnis mit `ADVANCE` gibt es `statements: []` und den Hinweis „Kein Mietverhältnis mit Vorauszahlungen in diesem Jahr.“

- [ ] **Schritt 1: Unit-Tests schreiben**

Zwei Einheiten mit 50 und 150 m², Jahr 2025 (365 Tage), Wasser 1.000,00 €:

```ts
it("verteilt nach Wohnfläche und lässt Leerstand beim Vermieter", () => {
  // A ganzjährig vermietet, B leer
  const draft = settlementDraft(input({ leases: [lease("A", "2020-01-01")], expenses: [cost("WATER", "1000")] }));
  expect(draft.statements[0].lines[0].amount.toFixed(2)).toBe("250.00");
  expect(draft.landlordShare.toFixed(2)).toBe("750.00");
});
it("teilt bei Mieterwechsel tagesgenau und ergibt mit Leerstand die volle Summe", () => {
  // A1 01.01.–30.04. (120 Tage), Leerstand 01.05.–31.05., A2 ab 01.06. (214 Tage)
  const draft = settlementDraft(input({ leases: [lease("A", "2020-01-01", "2025-04-30"), lease("A", "2025-06-01")], expenses: [cost("WATER", "1000")] }));
  expect(draft.statements.map((s) => s.days)).toEqual([120, 214]);
  expect(draft.statements.map((s) => s.lines[0].amount.toFixed(2))).toEqual(["82.19", "146.57"]);
  expect(draft.landlordShare.toFixed(2)).toBe("771.24");
});
it("rechnet im Schaltjahr mit 366 Tagen", () => {
  const draft = settlementDraft(input({ year: 2024, leases: [lease("A", "2020-01-01")], expenses: [cost("WATER", "1000")] }));
  expect(draft.daysInYear).toBe(366);
  expect(draft.statements[0].lines[0].amount.toFixed(2)).toBe("250.00");
});
it("rechnet nur Tage mit Vorauszahlung ab", () => {
  // Pauschale bis 30.06., Vorauszahlung ab 01.07. (184 Tage)
  const draft = settlementDraft(input({ leases: [lease("A", "2020-01-01", null, [["2020-01-01", "FLAT_RATE"], ["2025-07-01", "ADVANCE"]])], expenses: [cost("WATER", "1000")] }));
  expect(draft.statements[0].lines[0].amount.toFixed(2)).toBe("126.02");
});
it("verteilt nach Personen, direkt und Heizkosten laut Messdienst", () => { /* Personen 2 und 3 ganzjährig, Müll 500 → 200,00 / 300,00; Ausgabe mit unitId B 80 → nur B; Heizung A 410,00 */ });
it("rundet ab, sodass Mieter nie mehr als die Gesamtkosten tragen", () => {
  // drei gleich große Einheiten, alle vermietet, 100,00 € → je 33,33, Vermieter 0,01
});
it("blockiert bei fehlender Kostenart, fehlenden Personen oder fehlenden Heizkosten", () => {
  expect(settlementDraft(input({ expenses: [cost(null, "10")] })).blockers).toContain("1 Betriebskostenausgaben ohne Kostenart.");
});
it("berechnet Nachzahlung und Guthaben aus Vorauszahlungen", () => {
  // Kosten 250,00, Vorauszahlungen 300,00 → result -50.00
});
it("nennt die Abrechnungsfrist", () => { expect(settlementDeadline(2026).toISOString().slice(0, 10)).toBe("2027-12-31"); });
```

Die Helfer `input`, `lease` und `cost` stehen in der Testdatei und bauen ein `DraftInput` mit den beiden Einheiten.

- [ ] **Schritt 2:** `npm test -- settlement` ausführen. Erwartet: Die Tests schlagen fehl.

- [ ] **Schritt 3:** `settlementDraft` und `settlementDeadline` nach den Regeln oben umsetzen. Die Tageszählung erfolgt wie in `monthlyRent` über Millisekunden / 86 400 000.

- [ ] **Schritt 4:** `npm test` ausführen. Erwartet: grün.

- [ ] **Schritt 5: Commit**

`git commit -m "Nebenkosten: Berechnung des Abrechnungsentwurfs"`

---

### Aufgabe 4: Entwurfsseite „Abrechnung“ und Heizkosten erfassen

Diese Aufgabe gehört zu PR 3.

**Dateien:**
- Neu:
  - `src/modules/settlement/loader.ts`
  - `src/app/(stammdaten)/abrechnung/page.tsx`
  - `src/app/(stammdaten)/abrechnung/actions.ts`
  - `src/components/settlement/draft.tsx`
- Ändern:
  - `src/modules/settlement/service.ts` und `src/modules/settlement/validation.ts`
  - `src/components/stammdaten/navigation.tsx`: kein neuer Hauptpunkt
  - `src/app/(stammdaten)/mehr/page.tsx`: Link „Nebenkostenabrechnung“
  - `src/app/(stammdaten)/immobilien/[id]/page.tsx`: Link „Nebenkostenabrechnung“
- Tests: `tests/integration/settlement.test.ts`

**Schnittstellen:**
- Bereitgestellt:
  - `loadDraftInput(propertyId: string, year: number): Promise<DraftInput>`
    - Läuft in einer RepeatableRead-Transaktion und berücksichtigt nur aktive Datensätze.
    - Vorauszahlungen sind Σ `operating` / `heating` der aktiven `RentReceivable` mit `kind = RENT` und `period` im Jahr.
  - `openAdvances(propertyId, year): Promise<Record<string, Prisma.Decimal>>`: offene Beträge dieser Forderungen zum heutigen Tag, als Hinweis im PDF.
  - `setHeatingCharge(actor, { leaseId, year, amount, documentId? })`
    - Upsert, Audit `heating_charge.set` auf `Lease`.
    - Abgelehnt wird mit „Für dieses Jahr ist bereits eine Abrechnung festgeschrieben.“, wenn eine aktive `Settlement` für Objekt und Jahr existiert.
  - Seite `/abrechnung?objekt=<uuid>&jahr=<yyyy>`
    - Vorgabe ist das Vorjahr.
    - Ohne Objekt wird zuerst die Objektauswahl gezeigt.
- Genutzt: `settlementDraft` und `settlementDeadline` aus Aufgabe 3.

- [ ] **Schritt 1: Integrationstest schreiben**

Der Test `"lädt Vorauszahlungen und Ausgaben eines Jahres"`:
- Fixture mit Mietforderungen für 2000-01 und 2000-02 sowie einer Betriebskostenausgabe WATER im Jahr 2000 und einer im Jahr 2001.
- `loadDraftInput(propertyId, 2000)` liefert genau eine Ausgabe.
- Die Vorauszahlungen sind die Summe der beiden `operating`.
- Eine stornierte Forderung zählt nicht.

- [ ] **Schritt 2:** Ausführen. Erwartet: Der Test schlägt fehl.

- [ ] **Schritt 3: Loader und `setHeatingCharge` umsetzen**

- [ ] **Schritt 4: Seite umsetzen**

So soll sie aussehen:

```
Nebenkostenabrechnung                          [Objekt ▾] [Jahr ▾] [Anzeigen]
Abrechnung 2025 bis 31.12.2026 · Berechnungshilfe – bitte vor Versand prüfen.
┌ Hinweise / Blockaden (danger- bzw. warning-soft) ───────────────────────┐
┌ Kosten 2025: Kostenart | Schlüssel | Summe  · Vermieteranteil … ─────────┐
┌ EG links · Erika Muster · 365 Tage ──────────────────────────────────────┐
│ Positionen (Tabelle) · Vorauszahlungen · Nachzahlung 82,10 € / Guthaben  │
│ [Heizkosten laut Messdienst: ____ €  Speichern]   (nur Admin, nur Entwurf)│
```

- Fristwarnung (`warning`) ab dem 1.10. des Folgejahres.
- Leerzustand: „Für 2025 sind keine Betriebskosten erfasst.“
- `error.tsx` und `loading.tsx` der Gruppe greifen bereits.

- [ ] **Schritt 5:** Typecheck, Lint und die Integrationstests ausführen. Erwartet: grün. Dann die Seite einmal mit 375 px und einmal mit 1440 px im Browser ansehen, jeweils ein Screenshot.

- [ ] **Schritt 6: Commit**

`git commit -m "Nebenkosten: Entwurfsansicht und Heizkosten laut Messdienst"`

---

### Aufgabe 5: Festschreiben, Nachzahlung und Guthaben buchen

Diese Aufgabe ist PR 4, zusammen mit Aufgabe 6.

**Dateien:**
- Ändern:
  - `src/modules/settlement/service.ts`
  - `src/app/(stammdaten)/abrechnung/actions.ts` und `page.tsx`
  - `src/components/settlement/draft.tsx`
- Tests: `tests/integration/settlement.test.ts`

**Schnittstellen:**
- Bereitgestellt: `finalizeSettlement(actor: string, propertyId: string, year: number): Promise<string>`. Gibt die `settlementId` zurück.
  - Lädt den Entwurf mit `loadDraftInput` und `settlementDraft` innerhalb derselben serialisierbaren Transaktion (`writeMasterData`).
  - Abgelehnt wird:
    - mit „Die Abrechnung hat noch offene Punkte.“, wenn `blockers.length > 0`;
    - mit „Ohne Mietverhältnis mit Vorauszahlungen gibt es nichts abzurechnen.“, wenn es keine Statements gibt;
    - mit „Das Abrechnungsjahr ist noch nicht abgeschlossen.“, wenn `year >= aktuelles Berliner Jahr`.
  - `version` = (max. `version` für Objekt und Jahr) + 1, `settledOn = berlinToday()`.
  - Snapshot: `Settlement`, je Statement ein `SettlementStatement` mit Zeilen (`position` = Index).
  - Bei `result > 0` wird ein `RentReceivable` angelegt:
    - `kind: "SETTLEMENT"`, `period` = erster des Monats von `settledOn`,
    - `revision` = (max. `revision` für Lease, Periode und SETTLEMENT) + 1, ohne Treffer 0,
    - `dueOn = settledOn + 30 Tage`, `bookedOn = settledOn`,
    - `baseRent`, `operating` und `heating` sind 0, `settlementAmount = result`, `settlementStatementId`.
  - Bei `result < 0` wird ein `Payment` angelegt:
    - `origin: "SETTLEMENT_CREDIT"`, `propertyId`, `receivedOn = settledOn`, `amount = −result`,
    - `note: "Guthaben Nebenkostenabrechnung <Jahr>"`, `settlementStatementId`.
  - Audit: `settlement.finalized` (Settlement), `receivable.settlement_created` bzw. `payment.settlement_credit_created`.
  - Eine Verletzung des Teilindex (`P2002`) wird abgefangen, Meldung: „Für dieses Jahr wurde bereits eine Abrechnung festgeschrieben.“
- Erweitert: `allocate(...)` in `finance/service.ts`. Hat die Zahlung `origin = SETTLEMENT_CREDIT`, muss die Forderung zur `leaseId` des zugehörigen `SettlementStatement` gehören. Sonst lautet die Meldung „Ein Guthaben kann nur mit Forderungen desselben Mietverhältnisses verrechnet werden.“

- [ ] **Schritt 1: Integrationstests schreiben**

```ts
it("schreibt fest, bucht Nachzahlung und Guthaben atomar und protokolliert", async () => { /* zwei Leases: eine mit Nachzahlung, eine mit Guthaben; prüft Snapshot-Zeilen, Receivable.kind, Payment.origin, AuditEvent-Aktionen */ });
it("erhöht durch das Guthaben weder Eingänge noch Soll", async () => {
  const report = await financeReport(new Date(`${year + 1}-01-01`), 12, propertyId);
  expect(report.received.toFixed(2)).toBe("0.00");
  expect(report.scheduled.toFixed(2)).toBe("0.00");
});
it("verweigert zweites gleichzeitiges Festschreiben", async () => {
  const results = await Promise.allSettled([finalizeSettlement(actor, propertyId, year), finalizeSettlement(actor, propertyId, year)].map((p) => runFinanceWrite(() => p)));
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  expect(await db.settlement.count({ where: { propertyId, year, voidedOn: null } })).toBe(1);
});
it("verweigert Festschreiben mit offenen Punkten", async () => { /* Ausgabe ohne Kostenart → rejects "Die Abrechnung hat noch offene Punkte." */ });
it("lehnt Heizkostenänderung nach Festschreiben ab", async () => { /* setHeatingCharge rejects */ });
```

- [ ] **Schritt 2:** Ausführen. Erwartet: Die Tests schlagen fehl.

- [ ] **Schritt 3:** `finalizeSettlement` und die Prüfung in `allocate` umsetzen.

- [ ] **Schritt 4: Oberfläche**

1. Button „Abrechnung festschreiben“ nur für Admins, deaktiviert bei Blockern, mit `ConfirmDialog`. Der Dialogtext lautet: „Die Abrechnung wird unveränderlich gespeichert. Nachzahlungen werden als Forderung gebucht, Guthaben als Gutschrift.“
2. Festgeschriebene Fassungen erscheinen als Liste mit Version, Datum und Status.
3. In Finanzen › Zahlungen werden Gutschriften mit `origin = SETTLEMENT_CREDIT` als „Guthaben NK <Jahr>“ beschriftet. Forderungen mit `kind = SETTLEMENT` werden als „Nachzahlung NK“ statt mit dem Monat beschriftet.

- [ ] **Schritt 5:** Typecheck, Lint, Unit- und Integrationstests ausführen. Erwartet: grün.

- [ ] **Schritt 6: Commit**

`git commit -m "Nebenkosten: Abrechnung festschreiben und Ergebnis buchen"`

---

### Aufgabe 6: PDF je Mietverhältnis

Diese Aufgabe gehört zu PR 4.

**Dateien:**
- Ändern:
  - `src/modules/reports/content.ts`
  - `src/modules/reports/jobs.ts`
  - `src/app/(stammdaten)/abrechnung/actions.ts` und `page.tsx`
- Tests: `tests/integration/settlement.test.ts`

**Schnittstellen:**
- Erweitert:
  - `enqueueReport(userId, id, propertyId, type, period, months, settlementStatementId?: string)` speichert `settlementStatementId`.
  - `reportTypes.SETTLEMENT = "Nebenkostenabrechnung"`.
  - `reportTables(job)` bekommt einen Zweig für `SETTLEMENT`. Er liest ausschließlich den Snapshot (`SettlementStatement` mit Zeilen, Lease mit Parteien und Einheit, Objekt) und gibt aus:
    - Kopf mit Objekt, Einheit, Parteien, Zeitraum, Tagen und Fassung,
    - eine Tabelle mit Kostenart, Gesamtkosten, Schlüssel, Grundlage, Anteil und Betrag,
    - eine Summentabelle mit Kosten, Vorauszahlungen und Nachzahlung oder Guthaben,
    - den Hinweis „Berechnungshilfe – bitte vor Versand prüfen.“,
    - bei stornierter Fassung den Vermerk „Storniert am … – ‹Begründung›“.
- Aktion „PDF erstellen“ je Statement: legt einen Job für den angemeldeten Nutzer an. Der Download läuft über die bestehende Route `/api/berichte/[id]`, die Berichte bereits pro Nutzer autorisiert.
- `finalizeSettlement` reiht nach erfolgreichem Festschreiben für den handelnden Admin je Statement einen Job ein, in derselben Transaktion.

- [ ] **Schritt 1: Integrationstest schreiben**

Der Test `"rendert die Abrechnung aus dem Snapshot"`:
- Festschreiben, dann eine Ausgabe stornieren.
- `reportHtml(job)` enthält weiterhin den ursprünglichen Betrag.
- Das HTML enthält „Nebenkostenabrechnung“ und „Berechnungshilfe – bitte vor Versand prüfen.“

- [ ] **Schritt 2:** Ausführen. Erwartet: Der Test schlägt fehl.

- [ ] **Schritt 3:** Zweig in `reportTables` und Job-Erweiterung umsetzen.

- [ ] **Schritt 4:** Integrationstests ausführen. Erwartet: grün.

- [ ] **Schritt 5: Commit**

`git commit -m "Nebenkosten: PDF je Mietverhältnis aus dem Snapshot"`

---

### Aufgabe 7: Storno, Guthaben auszahlen, E2E und Dokumentation

Diese Aufgabe ist PR 5.

**Dateien:**
- Ändern:
  - `src/modules/settlement/service.ts`
  - `src/modules/finance/service.ts`
  - `src/app/(stammdaten)/abrechnung/*`
  - `src/app/(stammdaten)/finanzen/page.tsx` und `actions.ts`
  - `docs/FINANCE.md`, `docs/DATABASE.md`, `docs/SECURITY.md`, `docs/IMPLEMENTATION_STATUS.md`
  - `README.md` und die zweite README
- Tests:
  - `tests/integration/settlement.test.ts`
  - `tests/e2e/settlement.spec.ts` (neu)

**Schnittstellen:**
- Bereitgestellt:
  - `voidSettlement(actor, { id, reason })`
    - Abgelehnt mit „Löse zuerst die Zuordnungen der Nachzahlung oder des Guthabens.“, wenn eine zugehörige Nachzahlung aktive Zuordnungen hat, eine Gutschrift aktive Zuordnungen hat oder `paidOutOn` gesetzt ist.
    - Sonst werden storniert: Nachzahlungsforderungen und Gutschriften (gleiche Felder wie `reverseEntry`) und die Abrechnung (`voidedOn`, `voidReason`).
    - Audit: `settlement.voided`.
  - `payOutCredit(actor, { paymentId, paidOutOn })`
    - Nur für eine aktive Gutschrift mit `origin = SETTLEMENT_CREDIT` und Restbetrag > 0.
    - Setzt `paidOutOn` und `paidOutAmount = Restbetrag`.
    - Audit: `payment.credit_paid_out`.
    - Meldung bei Restbetrag 0: „Das Guthaben ist bereits vollständig verrechnet.“

- [ ] **Schritt 1: Integrationstests schreiben**

```ts
it("storniert eine Abrechnung und erlaubt eine neue Fassung", async () => { /* void → finalize → version 2, alte Receivable voided */ });
it("verweigert Storno bei verrechneter Nachzahlung", async () => { /* Zahlung zuordnen → rejects */ });
it("zahlt Restguthaben aus und weist es als Abfluss aus", async () => {
  // Guthaben 50,00, davon 20,00 verrechnet → paidOutAmount 30.00, report.received -30.00 im Auszahlungsmonat
});
it("lehnt Verrechnung mit fremdem Mietverhältnis ab", async () => { /* assignPayment(credit, receivable of other lease) rejects */ });
it("verweigert Schreibaktionen ohne Adminrolle", async () => { /* Viewer-Session: finalize/void/setAllocationKey actions → Meldung Administratorkonto */ });
```

- [ ] **Schritt 2:** Ausführen. Erwartet: Die Tests schlagen fehl.

- [ ] **Schritt 3:** `voidSettlement` und `payOutCredit` umsetzen.

- [ ] **Schritt 4: Oberfläche**

1. „Stornieren“ mit Begründung über einen `ConfirmDialog` an jeder aktiven Fassung.
2. „Guthaben auszahlen“ mit Datum in Finanzen › Zahlungen an Gutschriften.

- [ ] **Schritt 5: E2E-Test**

`tests/e2e/settlement.spec.ts` läuft mit synthetischen Daten aus `financeFixture` im Jahr 2000:
1. Die Ausgabe „Wasser“ mit Kostenart erfassen.
2. `/abrechnung?objekt=…&jahr=2000` öffnen.
3. Positionen und Nachzahlung prüfen.
4. Festschreiben und den Dialog bestätigen.
5. „PDF erstellen“ klicken und den Download (`application/pdf`) abwarten.

Ausführung: `npm run test:e2e -- settlement --trace off`, mit allen drei Projekten.

- [ ] **Schritt 6: Dokumentation**

Die Regeln aus der Spezifikation kommen knapp in `FINANCE.md`, die neuen Tabellen in `DATABASE.md` und die Rechte in die Berechtigungsmatrix von `SECURITY.md`. Im Projektstand und in beiden READMEs steht „Nebenkostenabrechnung (Heizkosten laut Messdienst)“. Die Nicht-Ziele werden als geplant bzw. nicht enthalten markiert.

- [ ] **Schritt 7: Meilensteinprüfung**

Gemäß `docs/TESTING.md`:
- `npx prisma validate`
- `npm run typecheck`
- `npm run lint`
- `npm test`
- `npm run test:integration`
- `npm run test:e2e -- --trace off`
- `npm run build`
- `npm audit`

Erwartet: alles grün. Abweichungen werden im PR dokumentiert.

- [ ] **Schritt 8: Commit**

`git commit -m "Nebenkosten: Storno, Guthaben auszahlen, E2E und Dokumentation"`
