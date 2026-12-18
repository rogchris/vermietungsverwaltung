# Portfolio-Import

Der Import ergänzt bestehende Objekte und Einheiten. Die JSON-Datei muss dem Schema in `src/modules/portfolio-transfer/portfolio-import-schema.ts` entsprechen. Für jede Einheit werden Objekt-ID und Einheitsbezeichnung benötigt. Die Datei enthält eine eindeutige `importId`, Finanzierungsdaten der Version 2, optionale manuelle Bewertungen mit Quelle und Mietverträge mit chronologisch sortierten Mietkonditionen. Reale Bestandsdaten gehören nicht ins Repository.

Vor einer produktiven Ausführung sind Datenbank und `private-data` zu sichern und eine Wiederherstellung zu prüfen. Der Probelauf lautet `npm run portfolio:import -- --file <Pfad> --dry-run`. Er validiert die Datei, löst Objekte und Einheiten auf und zeigt die geplanten Änderungen, ohne zu schreiben. Die Ausführung benötigt zusätzlich `--actor-id <UUID>` für das Audit. Die Ausgabe enthält anschließend die Portfolio-Summe.

Der Import schreibt in einer Datenbanktransaktion. Ein erneuter Lauf mit derselben `importId` und demselben Inhalt gibt `already-imported` zurück. Wird dieselbe ID mit anderem Inhalt verwendet, bricht er ab. Besteht für eine betroffene Einheit bereits ein Vertrag, bricht der gesamte Import vor dem Schreiben ab. Platzhaltermieter besitzen keine Telefonnummer und keine E-Mail-Adresse; die Pflichtfelder für die Anschrift enthalten ausdrücklich Platzhalterwerte und müssen später mit belegten Daten ersetzt werden.

Unbekannte Kaution, Betriebs- und Heizkosten werden als `null` gespeichert. `"0.00"` bedeutet dagegen einen bestätigten Nullbetrag. Für unbekannte Nebenkosten enthält die Monatsforderung nur die Kaltmiete; die Nebenkostenabrechnung meldet einen offenen Punkt und kann nicht festgeschrieben werden. Vertragsansicht und Dashboard zeigen die offenen Angaben als Aufgabe an.

Administratoren können eine unbekannte Kaution in den Vertragsdaten und unbekannte Nebenkosten an der jeweiligen historischen Mietkondition ergänzen. Bereits gebuchte Forderungen werden dabei nicht nachträglich verändert; eine Korrektur muss gesondert nachvollziehbar gebucht werden.

## Beginn der Mietforderungen

`startsOn` beschreibt den rechtlichen Vertragsbeginn; `receivablesFrom` ist der früheste Forderungsbeginn im System und muss innerhalb der Vertragslaufzeit liegen. Die erste Mietkondition gilt ab `startsOn`, spätere Konditionen können auch vor `receivablesFrom` beginnen. Für die Forderung am Stichtag zählt die dann gültige Kondition.

Ist ein historischer Vertragsbeginn nur ungefähr bekannt, setzt die Datei `startApproximate: true`. Die Vertragsliste, die Einheitsseite und die Vertragsdetails zeigen dann „Beginn ungefähr“ an. Der Forderungsbeginn bleibt davon unabhängig.

Der Worker ruft `generateReceivables` ausschließlich für den aktuellen Monat auf und holt alte Monate nicht nach. Auch ein manueller Aufruf für einen früheren Monat prüft `receivablesFrom`: Monate davor ergeben keine Forderung. Liegt `receivablesFrom` mitten im Monat, berechnet `monthlyRent` nur die verbleibenden Tage. Bestehende Verträge behalten `receivablesFrom = NULL`; für sie gilt weiterhin der Vertragsbeginn.

Der Integrationstest verwendet ausschließlich erfundene Daten: Vertragsbeginn Januar 2000, Forderungsbeginn März 2000 und eine Mieterhöhung im Februar. Januar und Februar erzeugen jeweils 0 Forderungen; März erzeugt genau eine über 1.100,00 €. Er prüft außerdem den Probelauf, den zweiten Import und den Abbruch bei vorhandenem Vertrag.
