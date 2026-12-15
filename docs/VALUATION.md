# Immobilienbewertung

## Ablauf

In der Immobilie unter **Wertentwicklung** Kaufnebenkosten, Zustand und Heizung ergänzen. Kaufdatum, Preis, Typ und Flächen bleiben in den Objektdaten. Bestandsübernahmen nutzen den erfassten Zustand. Annahmen aus Ankaufsszenarien werden nicht als bezahlte Nebenkosten verbucht.

Administratoren können **Bewertung aktualisieren** wählen, manuelle Werte mit Quelle bestätigen und korrigieren oder zurücknehmen. Das Öffnen der Übersicht prüft den Marktdaten-Cache. Eine neue Indexveröffentlichung allein überschreibt keinen bestätigten Wert. Bei der Speicherung der Objektstammdaten können bereits vorhandene geeignete Indizes verwendet werden.

Das Dashboard zeigt zum aktuellen Berliner Tag den aktiven Bestand oder das ausgewählte Objekt. Der Zeitraum der übrigen Finanzansichten hat keinen Einfluss auf diese Stichtagsbewertung. In beiden Ansichten erstellt **Bewertungsbericht erstellen** einen privaten Auftrag unter Berichte. Berechtigte Betrachter können eigene Berichte beauftragen. Änderungen am Bestand bleiben Administratoren vorbehalten.

## Markt und Grenzen

Die bundesweite Datenquelle ist die [deutsche Quartalsreihe bei Eurostat](https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/prc_hpi_q?geo=DE&lang=en&purchase=TOTAL&unit=I25_Q). Der Adapter prüft Dimensionen, Einheit, Gebiet und Quartale. Der Abruf am 15.12.2026 ergab 86 Quartale bis 2026-Q2, Datenstand 01.10.2026. Vorläufige Beobachtungen sind markiert. Vergleichsquelle ist [Destatis 61262-0002](https://genesis.destatis.de/datenbank/online/table/61262-0002).

Der [Destatis-Qualitätsbericht](https://www.destatis.de/DE/Methoden/Qualitaet/Qualitaetsberichte/Preise/haeuserpreisindex.html) und die [deutschen Eurostat-Metadaten](https://ec.europa.eu/eurostat/cache/metadata/EN/prc_hpi_esmshpi_de.htm) begrenzen den Einsatz des allgemeinen Index. In der Anwendung ist er nur für Einfamilienhäuser und Eigentumswohnungen freigeschaltet. Für ganze Mehrfamilienhäuser, gemischte Gebäude und sonstige Objekte ist eine geprüfte typgleiche Reihe erforderlich. Es gibt keine automatische Gleichsetzung mit einzelnen Wohnungen. Ohne passende Daten bleiben manuelle Bewertungen möglich.

Die [Immobilienpreis-Info des Gutachterausschusses Berlin](https://www.berlin.de/gutachterausschuss/marktinformationen/immobilienpreis-info/) liefert Preisniveaus für ausgewählte Segmente. Daraus wird keine Zeitreihe abgeleitet. Es ist kein regionaler Live-Feed vorinstalliert. Die Freigabe je Quelle setzt nachgewiesene kostenlose Nutzung einschließlich Speicherung, Berichtsausgabe, geografischer Abdeckung und methodischer Eignung voraus. [Destatis-Nutzungsbedingungen](https://www.destatis.de/DE/Service/Impressum/copyright-allgemein.html) und produktspezifische Hinweise beachten.

### Geprüfte Quellen ergänzen

`VALUATION_FEEDS` ist ein JSON-Array mit bis zu zwölf öffentlichen HTTPS-Quellen. Jeder Eintrag enthält `url`, `source` (inklusive erforderlicher Attribution) und `type` (Prisma PropertyType). Optional `prefix` als ein- bis fünfstelliger PLZ-Präfix und `state` als Bundeslandcode der Anwendung setzen. Keine Zugangsdaten in URLs eintragen. Das Ziel liefert ein Objekt mit `updated` (ISO-Kalendertag) und `points` (Liste mit `period` im Format YYYY-Q1 bis YYYY-Q4, positivem numerischem `value` und optionalem booleschem `provisional`). Für Daten ohne kompatible API kann `VALUATION_SERIES` dieselben Felder inklusive Punkten als lokal geprüfte Liste bereitstellen. Andere Quellformate benötigen einen eigenen Adapter. Leere Listen sind zulässig.

Die Auswahl erfolgt lokal. Die Reihenfolge ist PLZ, Bundesland, bundesweit passender Gebäudetyp, allgemeiner Wohnindex. Innerhalb eines Rangs gilt zuerst der längste passende Präfix, bei Gleichstand die Reihenfolge der Konfiguration. Kein Versand von Adressen. Nur vollständige Paare aus derselben Reihe werden verwendet. Der Cache gilt für 24 Stunden, die manuelle Aktualisierung fordert eine neue Abfrage an. Bei Ausfall bleibt der letzte verfügbare Datenstand mit Hinweis nutzbar. Es gibt keinen Zeitplan und keinen neuen Dienst. Für isolierte Produktionsnetze siehe [Betrieb](DEPLOYMENT.md).

## Berechnungen und Datenqualität

- Indexwert = bestätigter Basisbetrag × Zielindex / Basisindex. Das Basisquartal folgt aus dem Kaufdatum oder der letzten gültigen manuellen Bewertung. Der Zielstichtag ist das Ende des jüngsten geeigneten abgeschlossenen Folgequartals. Keine Interpolation oder Hochrechnung auf den heutigen Tag.
- Der absolute Zuwachs ist der Marktwert abzüglich Kaufpreis. Die prozentuale Veränderung bezieht sich auf den ursprünglichen Preis. CAGR verwendet das Verhältnis von Marktwert zu Kaufpreis hoch 365,2425 geteilt durch die verstrichenen Tage als Exponent, anschließend minus eins. Kein CAGR ohne positive Dauer und positiven Kaufpreis.
- Kaufpreis plus tatsächliche Kaufnebenkosten ergibt die Anschaffungskosten. Der bereinigte rechnerische Zuwachs zieht diese und wertrelevante Investitionen vom Marktwert ab. Er stellt keinen realisierten oder steuerlichen Gewinn dar. Kosten werden vom Erwerb bis zum Auswertungstag einbezogen. Bei älteren Marktwerten ist dieser Zeitversatz zu beachten.
- Nicht stornierte Ausgaben zählen einmal, auch wenn sie mit Reparaturen verknüpft sind. Modernisierung ist regelbasiert voll investiv, sonstige Kosten sind prüfpflichtig. Die übrigen eindeutigen Kostenarten sind standardmäßig nicht investiv. Bei gemischten Belegen einen Euroanteil bestätigen oder als ungeklärt vormerken. Zuordnungen bilden eine Historie mit Akteur, Regel, Betrag und Zeitpunkt. Die jüngste manuelle Entscheidung geht vor. Offene Anteile werden separat genannt und nicht abgezogen. Ohne Ausgaben kann das Fehlen von Investitionen ausdrücklich bestätigt werden.
- Die aktuelle Jahresnettokaltmiete verwendet die gültigen Grundmieten mal zwölf, einschließlich bestätigter Leerstände mit null. Die historische Sollmiete summiert je Vertrag und Monat die taggenau geschuldete Grundmiete vom Tag nach dem Vorjahresstichtag bis einschließlich heute. Sie enthält keine Zahlungseingänge, Betriebs- oder Heizkosten. Fehlende Konditionen oder eine kürzere Besitzdauer beeinträchtigen die Abdeckung. Nicht dokumentierte Verträge lassen sich aus einem als leerstehend gepflegten Bestand nicht rekonstruieren.
- Prisma Decimal und PostgreSQL NUMERIC halten Geldwerte. Monatliche Teilbeträge und Immobilienwerte werden kaufmännisch auf Cent gerundet, Verhältnisse erst bei der Anzeige auf zwei Nachkommastellen. Für jede Rendite wird die Summe der aktuellen Jahresnettokaltmieten durch die Summe der passenden Kaufpreise oder Marktwerte derselben Immobilien geteilt. Fehlende Angaben und Nullnenner ergeben keine Verhältniszahl.
- Die Übersicht markiert Lücken in Kaufdaten, Zustand, Flächen, Mieten, Investitionen und Bewertungen. Veraltete Werte bleiben ab dem ersten Jahrestag gekennzeichnet enthalten. Ein neuer geeigneter Index wird unabhängig davon angezeigt. Der historische Portfolioverlauf beginnt, sobald für alle aktuell bewerteten Objekte mindestens eine gültige Beobachtung vorliegt. Zwischen Beobachtungen gilt der jeweils letzte gültige Stand.

## Versionierung und PDF

Die Migrationen `20261215000100_valuation` und `20261215000200_investment_review` ergänzen Stammdaten, Zuordnungen, Indexcache, Bewertungsverlauf und Berichtsdaten. Vor einer produktiven Migration Sicherung und Wiederherstellung prüfen. Mit dem vorhandenen Migrationsprozess vor App und Worker einspielen. Bei Rückfall die neuen Aufträge zuvor abarbeiten und die zusätzlichen Daten erhalten. Eine ältere Anwendung kennt den neuen Berichtstyp nicht.

Ein partieller eindeutiger Index erlaubt pro Objekt und Tag nur eine gültige Version. Korrekturen und Rücknahmen laufen mit dem Audit in einer serialisierbaren Transaktion. Automatische Folgewerte werden bis zur nächsten unabhängigen manuellen Basis neu berechnet. Fehlen Indexpaare, bleiben die alten Versionen ungültig dokumentiert. Die nächste Aktualisierung versucht die Berechnung erneut.

Der Auftrag speichert im Format 1 unter `ReportJob.valuationSnapshot` die Stichtagsdaten einschließlich Konditionen, Kostenentscheidungen, Bewertungsversionen, Indexpunkten, Ergebnissen und freigegebenem Text. Ein Trigger sperrt nachträgliche Änderungen. Das HTML für den Bewertungsabschnitt wird nur aus diesem Stand erzeugt. Die ursprüngliche PDF-Datei bleibt das Ausgabeartefakt. Eine erneute Chromium-Ausgabe muss nicht byteidentisch sein. Bankmappen ohne verknüpftes Bestandsobjekt verwenden weiterhin die Ankaufsdaten. Beide Berichtsarten kennzeichnen vorläufige Werte und Bewertungsgrenzen.

## Optionale KI

Beispiel für die Serverumgebung

```dotenv
AI_ENABLED=false
AI_PROVIDER=hetzner
AI_BASE_URL=https://inference.hetzner.com/v1
AI_API_KEY=
AI_MODEL=zai-org/GLM-5.3-Flash
AI_TIMEOUT_MS=15000
AI_MAX_OUTPUT_TOKENS=800
```

[Hetzner Textgenerierung](https://docs.hetzner.com/ai/inference-api/api-usage/text-generation/) nennt das Modellbeispiel. Vor Aktivierung die tatsächliche Verfügbarkeit per GET /v1/models mit dem eigenen Token prüfen. Der [kompatible Endpunkt](https://docs.hetzner.com/ai/inference-api/api-usage/compatibility/) verwendet POST /v1/chat/completions, max_tokens und für strukturierte Antworten json_object. Der alternative Anbietername `openai-compatible` erfordert eine explizite HTTPS-Basisadresse. Keine Schlüssel in Client-Variablen, Git oder Logs speichern.

Der Server prüft Konfiguration, Zugriff und Ausgabeschema. Limit je Prozess und Nutzer ist eine Anfrage in 15 Sekunden. Timeout 500 bis 60000 ms, Ausgabe 64 bis 4096 Tokens. Die Schnittstelle nimmt Text und JSON entgegen und liefert Status, verfügbare Tokenzahlen und optional Kosten. Weder Kosten noch Nutzungsdaten werden geschätzt. Die Testumgebung deaktiviert echte KI-Anfragen.

Der Analyseadapter sendet ausgewählte aggregierte Quoten, Abdeckung und Prüfhinweise. Die optionale Ausgabenhilfe erhält nur die Kostenart, keine Rechnung oder Freitexte. Sie kann daher nur allgemeine Prüfkriterien nennen. Keine automatische Übernahme. Vor dem Export den gesamten Text prüfen und aktiv freigeben. Die Signatur bindet ihn an das Konto, den Objektumfang, den Stichtag und die Kennzahlen. Das PDF löst keine Anfrage aus. Bei fehlender Freigabe, deaktivierter KI oder Ausfall bleibt die rein rechnerische Nutzung möglich.
