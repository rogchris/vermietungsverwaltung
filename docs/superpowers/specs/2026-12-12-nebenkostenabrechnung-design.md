# Design: Nebenkostenabrechnung

Stand: 2026-12-12 · Status: Entwurf zur Freigabe

## Zweck

Die App soll für jedes Objekt die jährliche Betriebskostenabrechnung je Mietverhältnis erstellen:

- umlagefähige Kosten nach Verteilerschlüssel verteilen,
- die Betriebs- und Heizkostenvorauszahlungen abziehen,
- Nachzahlung oder Guthaben ausweisen,
- je Mietverhältnis ein PDF liefern.

Damit entfällt die Abrechnung per Tabellenkalkulation. Zugleich schließt die Funktion die wichtigste Lücke für einen späteren Verkauf der App.

## Ziele

- Ausgaben der Kategorie „Betriebskosten“ tragen eine Kostenart nach § 2 BetrKV (Nr. 1–17, „Sonstige“ mit Freitext).
- Je Objekt und Kostenart ist ein Verteilerschlüssel festgelegt:
  - Wohnfläche (Standard),
  - Anzahl Einheiten,
  - Personen,
  - direkte Zuordnung.
- Heizkosten (Variante A, freigegeben): Der Betrag je Mietverhältnis wird aus der Messdienst-Abrechnung übernommen. Die App rechnet nicht selbst nach Verbrauch.
- Ein Abrechnungsentwurf je Objekt und Kalenderjahr zeigt je Mietverhältnis:
  - Kostenpositionen mit Schlüssel und Anteil,
  - belegte Tage,
  - Vorauszahlungen,
  - Ergebnis.
- Festschreiben erzeugt eine unveränderliche Abrechnung, ein PDF je Mietverhältnis und die Buchung des Ergebnisses.
- Korrektur erfolgt über Storno und eine neue Fassung.
- Die App weist auf die Abrechnungsfrist hin: 12 Monate nach Ende des Abrechnungszeitraums.

## Nicht-Ziele (diese Ausbaustufe)

- Verbrauchsabrechnung aus Zählerständen (Heizung, Wasser) und Zählerverwaltung.
- Vom Kalenderjahr abweichende Abrechnungszeiträume.
- Vorwegabzug für Gewerbeeinheiten und gemischt genutzte Objekte. Gewerbeeinheiten werden wie Wohneinheiten behandelt; das Handbuch weist auf die Einschränkung hin.
- Haushaltsnahe Dienstleistungen (§ 35a EStG) im PDF.
- Versand per E-Mail. Das PDF wird nur heruntergeladen.
- Anpassungsvorschlag für künftige Vorauszahlungen. Das ist eine sinnvolle Folgestufe.

## Anti-Ziele

Die Funktion gilt als gescheitert, auch wenn sie technisch läuft, wenn:

- Beträge mit Gleitkommazahlen berechnet werden oder Rundungsdifferenzen dem Mieter angelastet werden.
- eine festgeschriebene Abrechnung nachträglich still verändert werden kann.
- Leerstandsanteile auf Mieter umgelegt werden.
- ein Guthaben als Zahlungseingang im Cashflow erscheint.
- die App Rechtssicherheit behauptet. Sie liefert Berechnung und Nachweis, die Prüfung bleibt beim Vermieter.

## Rahmenbedingungen

Aus AGENTS.md und docs/FINANCE.md:

- Geld als `Decimal`, Rundung HALF_UP auf zwei Stellen.
- Kalendertage in Europe/Berlin.
- Mutationen und Audit werden gemeinsam serialisierbar geschrieben.
- Schreibrechte nur für die Rolle `ADMIN`; jede Seite, Action und Route wird selbst abgesichert.
- Schemaänderungen nur per Migration.
- Synthetische Testdaten.
- Bestehende Stornologik und den Berichts-Worker wiederverwenden.

## Ansätze

Freigegeben wurde **A**.

| Ansatz | Kurzbeschreibung | Abwägung |
|---|---|---|
| **A: Heizkosten aus der Messdienst-Abrechnung übernehmen, übrige Kosten per Schlüssel** | Betrag je Mietverhältnis eintragen | Deckt die meisten Objekte mit Zentralheizung ab und hält den Umfang klein. Abhängig von einem externen Messdienst. |
| B: Verbrauchsrechnung nach HeizkostenV aus Zählerständen | App rechnet selbst nach Verbrauch | Vollständig, aber deutlich größer: Zähler, Ablesungen, Grund- und Verbrauchsanteil, Schätzungen. Fehleranfällig. |
| C: Nur Kosten ohne Heizung | Heizkosten bleiben außen vor | Kleinster Umfang. Unbrauchbar für Zentralheizungen. |

Variante C ist in A enthalten: Ohne Heizkostenvorauszahlung und ohne Heizkostenbeträge entfällt der Heizteil.

## Fachliche Regeln

**Zeitraum und Kosten**
- **Abrechnungszeitraum:** Kalenderjahr, 1.1. bis 31.12. (Berlin).
- **Zuordnung der Kosten nach dem Abflussprinzip:** Eine Ausgabe gehört in das Jahr ihres `paidOn`. Stornierte Ausgaben zählen nicht. *(Eigene Entscheidung: entspricht der vorhandenen Ausgabenerfassung; das Leistungsprinzip wäre eine spätere Option.)*
- **Ausgaben mit Einheit** (`unitId` gesetzt) werden direkt dieser Einheit zugeordnet, unabhängig vom Objektschlüssel.

**Verteilung**
- **Zeitanteil:** Jedes Mietverhältnis trägt seinen Anteil nur für die belegten Tage im Jahr. Es wird auf Einheit-Tage gerechnet: Anteil = Schlüsselgröße × belegte Tage / (Summe der Schlüsselgrößen aller Einheiten × Tage des Jahres).
- **Leerstand:** Einheiten ohne laufenden Vertrag zählen in der Summe mit; ihr Anteil verbleibt beim Vermieter.
- **Wohnfläche:** `RentalUnit.livingArea` aller Einheiten des Objekts.
- **Anzahl Einheiten:** Jede Einheit des Objekts zählt 1. Archivierte oder gelöschte Einheiten zählen nicht.
- **Personen:**
  - Die Personenzahl je Mietverhältnis wird historisiert, damit ein Wechsel im Jahr tagesgenau zählt. Neu ist eine Tabelle `LeaseOccupancy(leaseId, effectiveFrom, persons)`.
  - Leere Einheiten zählen 0 Personen. Die Kosten verteilen sich dann nur auf belegte Personen-Tage; es fällt kein Leerstandsanteil an.
  - Fehlt bei einem Mietverhältnis die Personenzahl, blockiert der Entwurf das Festschreiben mit einem sichtbaren Hinweis.
- **Rundung:** Jede Position je Mietverhältnis wird einmal auf volle Cent **abgerundet**. Die Rundungsdifferenz zur Gesamtsumme verbleibt beim Vermieter und ist im Entwurf sichtbar. Der Mieter trägt nie mehr als seinen ungerundeten Anteil. *(Im Plan korrigiert: HALF_UP könnte in Summe mehr als die Gesamtkosten umlegen.)*

**Heizkosten**
- Je Mietverhältnis und Jahr wird ein Betrag erfasst, der Messdienst-Beleg optional als Dokument verknüpft.
- Der Entwurf vergleicht die Summe der erfassten Beträge mit den Ausgaben der Kostenart Heizung und Warmwasser und zeigt die Differenz an. Die Differenz ist ein Hinweis, keine Blockade.

**Vorauszahlungen**
- Angerechnet werden die **gebuchten** Betriebs- und Heizkostenanteile (`operating`, `heating`) der aktiven Mietforderungen des Jahres.
- *(Eigene Entscheidung: Nicht bezahlte Vorauszahlungen bleiben als offene Forderungen bestehen. Würde nur Gezahltes angerechnet, entstünde eine Doppelforderung. Das PDF weist offene Vorauszahlungen gesondert als Hinweis aus.)*
- Nur Konditionen mit `ChargeMode.ADVANCE` werden abgerechnet. `FLAT_RATE` und `NONE` erscheinen im Entwurf als „nicht abzurechnen“ und erzeugen keine Abrechnung für diesen Teil.

**Vertragsparteien**
- Eine Abrechnung je Mietverhältnis, adressiert an alle Vertragsparteien (`LeaseTenant`).

## Ablauf und Oberfläche

**Ausgabe erfassen** (Finanzen › Buchen)
- Bei Kategorie „Betriebskosten“ ist die Kostenart Pflicht.
- Bestehende Betriebskostenausgaben ohne Kostenart erscheinen im Entwurf als „Kostenart fehlt“ und blockieren das Festschreiben.
- Die Kostenart kann einmalig nachgetragen werden: Metadatenänderung mit Auditeintrag, Betrag unverändert.

**Objekt › Abschnitt „Nebenkosten“**
- Tabelle Kostenart → Verteilerschlüssel.
- Nicht gesetzte Kostenarten verwenden die Wohnfläche.

**Mietvertrag › Personenzahl**
- Eintrag mit „gültig ab“.

**Neuer Bereich „Abrechnung“** (`/abrechnung?objekt=…&jahr=…`, erreichbar über „Mehr“ und über das Objekt)
1. Der Entwurf wird live berechnet und nicht gespeichert:
   - Gesamtkosten je Kostenart,
   - je Mietverhältnis eine Karte mit Positionen, Tagen, Vorauszahlungen und Ergebnis,
   - Hinweise und Blockaden (fehlende Kostenart, fehlende Personenzahl, Heizkostendifferenz).
2. Heizkosten je Mietverhältnis werden in einem Formular in der Ansicht erfasst.
3. „Abrechnung festschreiben“ öffnet einen ConfirmDialog. Danach gilt:
   - Die Abrechnung ist gespeichert.
   - Die PDF-Jobs sind eingereiht.
   - Die Ergebnisse sind gebucht.
4. Festgeschriebene Abrechnungen erscheinen mit Status, PDF-Download und „Stornieren“ (mit Begründung).
5. Der Fristhinweis zeigt „Abrechnung 2026 bis 31.12.2027“ und wird ab drei Monaten vor Ablauf als Warnung hervorgehoben.

**Zustände**
- Laden, leer (keine Betriebskosten im Jahr), Fehler, blockiert und festgeschrieben werden unterschieden.

## Daten (Migration)

- **Enum `OperatingCostType`** mit den BetrKV-Nummern 1–17 und `OTHER`. `HEATING` deckt Nr. 4–6 ab. Die genaue Liste und die deutschen Labels stehen in `presentation.ts`.
- **`Expense.operatingCostType`** (optional), zusätzlich `operatingCostNote` für „Sonstige“.
  - Die Pflicht bei `category = OPERATING` prüfen Zod und der Service.
  - Kein DB-Constraint, damit Altdaten migrierbar bleiben.
- **`CostAllocationKey(propertyId, costType, key)`**:
  - Eindeutig je Objekt und Kostenart.
  - `key` ist ein Enum: `AREA`, `UNITS`, `PERSONS`, `DIRECT`.
- **`LeaseOccupancy(id, leaseId, effectiveFrom, persons)`**: eindeutig je Mietverhältnis und Datum.
- **`HeatingCharge(id, leaseId, year, amount, documentId?)`**: eindeutig je Mietverhältnis und Jahr, solange keine festgeschriebene Abrechnung darauf verweist.
- **`Settlement(id, propertyId, year, version, settledOn, voidedOn?, voidReason?)`**: höchstens eine aktive Fassung je Objekt und Jahr.
- **`SettlementStatement(id, settlementId, leaseId, days, totalCosts, advances, result)`**: Snapshot je Mietverhältnis.
- **`SettlementLine(id, statementId, costType, label, key, totalAmount, basis, share, amount)`**: Snapshot der Positionen, inklusive Heizkosten.
  - Spätere Änderungen an Flächen, Schlüsseln oder Ausgaben verändern festgeschriebene Abrechnungen nicht.
- **Nachzahlung:** neuer `ReceivableKind.SETTLEMENT`.
  - Die Forderung trägt den Betrag in einem neuen Feld `settlementAmount`, mit Bezug auf `SettlementStatement`.
  - `baseRent`, `operating` und `heating` sind 0.
  - Fälligkeit: 30 Tage nach Festschreiben. *(Eigene Entscheidung, gängige Praxis.)*
  - Die bestehende Zuordnungs- und Stornologik gilt unverändert.
- **Guthaben:** Gutschrift, die die Ist-Einnahmen nicht erhöht.
  - Es gibt zwei Wege: Verrechnung mit offenen Forderungen desselben Mietverhältnisses über eine Zuordnung, oder Auszahlung als eigener Ausgang mit Datum.
  - Die konkrete Modellierung (eigene Tabelle `SettlementCredit` mit Verrechnungen, oder Erweiterung von `Payment` um eine Herkunft) entscheidet der Umsetzende. Bedingung: Guthaben dürfen in `financeReport` weder als Eingang noch als Ausgabe zählen. Nur die Auszahlung ist ein Geldabfluss.
- **`ReportType.SETTLEMENT`** für das PDF über den bestehenden Worker. Die Berichtsdatei wird je `SettlementStatement` aus dem Snapshot erzeugt. Beim Festschreiben wird sie für den handelnden Admin eingereiht. Andere Nutzer erzeugen sie bei Bedarf selbst, weil Berichtsdownloads je Nutzer autorisiert sind.
- **Guthaben** (im Plan entschieden): `Payment` mit `origin = SETTLEMENT_CREDIT`. Es zählt nicht zu den Eingängen. Eine Auszahlung (`paidOutOn`, `paidOutAmount`) mindert die Eingänge im Auszahlungszeitraum.

## Storno

- „Stornieren“ setzt `voidedOn` und `voidReason` an der Abrechnung.
- Die Nachzahlungsforderung wird über `reverseEntry` storniert; bestehende Zuordnungen werden dabei gelöst.
- Gutschriften werden storniert. Bereits verrechnete oder ausgezahlte Gutschriften müssen vorher gelöst werden, sonst verweigert die App das Storno mit Hinweis.
- Danach kann eine neue Fassung (`version + 1`) festgeschrieben werden.
- PDFs früherer Fassungen bleiben abrufbar und sind als storniert gekennzeichnet.

## Rechte und Audit

- Lesen (Entwurf, Abrechnungen, PDFs): wie die Finanzen, also alle angemeldeten Rollen gemäß Berechtigungsmatrix.
- Schreiben: nur `ADMIN`. Das gilt für Kostenart, Schlüssel, Personenzahl, Heizkosten, Festschreiben und Storno.
- Auditereignisse halten nur Aktion, Akteur, Entität, Referenz und Zeit fest:
  - Festschreiben,
  - Storno,
  - Schlüsseländerung,
  - Nachtrag der Kostenart,
  - Personenzahl,
  - Heizkosten.

## Tests

**Unit** (`calculation`)
- Flächenschlüssel mit Leerstand.
- Mieterwechsel im Jahr.
- Schaltjahr.
- Personenwechsel.
- Direkte Zuordnung.
- Rundungsrest beim Vermieter.
- Pauschale und Keine.
- Fehlende Grundlagen blockieren.

**Integration** (PostgreSQL)
- Festschreiben bucht Nachzahlung und Gutschrift atomar, mit Audit.
- Zweites Festschreiben je Objekt und Jahr wird verweigert.
- Storno und neue Fassung.
- Gutschrift wirkt nicht auf Cashflow.
- `VIEWER` darf nicht schreiben.

**E2E** (ein Ablauf, Desktop und Smartphone)
- Kostenart erfassen, Entwurf prüfen, festschreiben, PDF herunterladen.

## Dokumentation

- `docs/FINANCE.md` um die Abrechnungsregeln ergänzen.
- `docs/DATABASE.md` um die neuen Tabellen ergänzen.
- Berechtigungsmatrix in `docs/SECURITY.md` aktualisieren.
- Beide READMEs anpassen.
- `docs/IMPLEMENTATION_STATUS.md` aktualisieren.

## Offen für den Umsetzenden

- Modellierung der Gutschrift, innerhalb der genannten Bedingungen.
- Exakte Enum-Liste der Kostenarten und Labels.
- Layout des PDFs. Orientierung an den vorhandenen Berichten, Pflichtangaben nach üblicher Praxis:
  - Zeitraum,
  - Gesamtkosten,
  - Schlüssel,
  - Anteil,
  - Vorauszahlungen,
  - Ergebnis.
- Reihenfolge der Umsetzung in sinnvolle Pull Requests:
  1. Schema und Kostenart,
  2. Schlüssel und Personen,
  3. Entwurf,
  4. Festschreiben und PDF,
  5. Storno.
