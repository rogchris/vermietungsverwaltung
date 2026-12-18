# Datenaustausch mit ImmoRadar

Die Vermietungsverwaltung und ImmoRadar bleiben getrennte Anwendungen und Datenbanken. Der lokale Austausch erfolgt über versionierte UTF-8-JSON-Dateien. Die Beispiele unter `docs/examples` sind synthetisch und müssen in beiden Repositories inhaltlich identisch bleiben.

## Portfolio-Summe an ImmoRadar

Administratoren können unter Ankauf eine `portfolio-summary`-Datei herunterladen. Der geschützte Download enthält nur Stichtag, monatlichen Überschuss, Darlehenssumme, Wertsumme sowie bei unvollständiger Datengrundlage die fehlenden Datenarten. Objekt- und Mieterdetails werden nicht exportiert. Antworten werden mit `Cache-Control: private, no-store` ausgeliefert.

`bankFinancing` Version 1 bleibt lesbar. Ihre Zahlen werden als vorhandene Altwerte interpretiert; fehlende laufende Eigentümerkosten bleiben unbekannt. Für eine vollständige Zusammenfassung ist Version 2 erforderlich:

```json
{
  "version": 2,
  "reportedOn": "2026-12-01",
  "balance": "300000.00",
  "monthlyPayment": "1200.00",
  "monthlyOwnerCosts": "100.00",
  "rentIsNet": false,
  "approximate": false
}
```

Geldwerte in Version 2 sind Dezimaltexte mit zwei Nachkommastellen. `buildPortfolioSummary` zieht standardmäßig 4 % Mietausfall von den aktiven Vertragskaltmieten ab; der Prozentsatz kann als dritter Parameter übergeben werden. Bei `rentIsNet: false` wird der Mietausfall von der Kaltmiete abgezogen. Bei `rentIsNet: true` wird die Mietangabe nicht nochmals um Mietausfall gekürzt. In beiden Fällen werden `monthlyOwnerCosts` und anschließend die Kreditrate abgezogen. `null` bedeutet unbekannt; fehlende Eigentümerkosten machen daher den Überschuss unbekannt. Eigengenutzte Immobilien werden nicht in die Vermietungssumme eingerechnet. Gemischte Eigennutzung bleibt offen, da ihre Aufteilung nicht sicher aus den Bestandsdaten folgt. Fehlende Miete, Finanzierung oder Bewertung machen die Summe unvollständig; der Überschuss ist dann `null`.

## Kandidat aus ImmoRadar

Administratoren importieren `purchase-candidate` Version 1 unter Ankauf. Unbekannte Versionen und zusätzliche Felder werden abgelehnt. Die JSON-Nutzdaten werden validiert und strukturell unverändert gespeichert. Ein erneuter Import derselben `candidate_id` aktualisiert die gespeicherte Version statt einen weiteren Kandidaten anzulegen.

Die Detailansicht zeigt Inserat, belegte Werte, Rechenannahmen, Ist- und Soll-Miete, Normal- und Stressfall, beide Urteile sowie offene Punkte. Alle Werte bleiben als Vorprüfung gekennzeichnet. Bei der Übernahme werden fehlende Angaben abgefragt; der Kandidat selbst bleibt unverändert. Mehrfaches Absenden verknüpft dasselbe Kaufprojekt.

Nach der Übernahme kann ein Basis-Szenario der Vermietungsverwaltung mit der bestehenden `acquisitionScenario`-Funktion gegen die ImmoRadar-Monatswerte gerechnet werden. Normal- und Stressfall sowie Ist- und Soll-Miete werden separat verglichen. Abweichungen über 1,00 € pro Monat werden markiert; kein Ergebnis wird automatisch überschrieben.

## Tests

Die Integrations- und Unit-Tests verwenden ausschließlich synthetische Daten. Beide Repositories validieren die gemeinsamen Beispieldateien mit ihren jeweiligen Schemas. PostgreSQL-Integrationen benötigen die isolierte Datenbank `vermietung_test` gemäß [Testanleitung](TESTING.md).
