# Architektur

Die Webanwendung nutzt den Next.js App Router unter Node.js. PostgreSQL speichert Fach- und Sitzungsdaten. Prisma-Migrationen definieren das Schema. Ein separater Worker liest PDF-Aufträge aus derselben Datenbank. Dokumente und fertige Berichte liegen im privaten Dateispeicher.

`src/app` enthält Seiten, Server Actions und Downloads. Wiederverwendbare UI-Bausteine liegen in `src/components`, die Fachlogik in `src/modules` und die technische Infrastruktur in `src/lib`. Die Fachmodule decken unter anderem Stammdaten, Verträge, Finanzen, Dokumente, Berichte, Ankauf und Bankmappen ab.

## Oberfläche

Die Gestaltung folgt der Richtung „Freundlich“: heller grüngrauer Hintergrund, weiße Karten mit großen Rundungen, Petrol als einziger Akzent und runde Schaltflächen. Die Farben stehen als Tokens in `src/app/globals.css`. Text- und Akzentfarben erreichen auf Karte und Hintergrund mindestens 4,5:1. Die Schrift Plus Jakarta Sans kommt als npm-Paket `@fontsource-variable/plus-jakarta-sans` (OFL) mit der Anwendung, damit der Browser keine Schrift von Dritten lädt. Fachbegriffe wie Immobilien, Mietverträge und Finanzen bleiben unverändert, freundlicher wird nur der Ton der Texte. Das Dashboard beginnt mit einem Satz, der die offenen Themen zusammenfasst. Darunter folgen Karten für überfällige Mieten und Leerstand sowie die Kennzahlen mit dem Anteil der eingegangenen Sollmiete.

Der Bereich der Stammdaten zeigt beim Laden einen Platzhalter in der Form einer Seite. Die Navigation bleibt dabei bedienbar. Fehlerseiten und die Seite für unbekannte Adressen sind deutschsprachig, setzen den Fokus auf ihre Überschrift und führen zum Dashboard. Die Fehlerseite zeigt keine Fehlermeldung, sondern nur die Fehlerreferenz von Next.js für den Abgleich mit dem Serverprotokoll. Farben für Erfolg, Warnung und Gefahr sind im Theme definiert. Statusabzeichen ergänzen den Text farblich und ersetzen ihn nicht.

Auf dem Smartphone zeigt die untere Leiste fünf Bereiche. Mieter, Mietverträge, Dokumente und Berichte erreicht man dort über „Mehr“, das dann hervorgehoben ist. Ab der mittleren Breite zeigt eine Pillenleiste über dem Inhalt alle Bereiche direkt und bricht bei Bedarf um. Gefährliche Aktionen wie Archivieren, Stornieren oder Anonymisieren bestätigt man in einem eigenen Dialog. Er nutzt das native `dialog`-Element, startet den Fokus auf „Abbrechen“ und schließt mit Escape. Die Warnung vor ungespeicherten Änderungen bleibt die Abfrage des Browsers, weil sie eine laufende Navigation anhalten muss. Erfolgsmeldungen erscheinen einheitlich als Statusmeldung mit Symbol. Fehler stehen als Alarmmeldung direkt am Formular.

Das Dashboard zeigt oben Kennzahlen zu Vermietung, Leerstand, Cashflow und Rückständen. Darunter listet „Was ist zu tun?“ überfällige offene Mieten, die älteste zuerst, mit Link zum Mietvertrag sowie leerstehende Einheiten. Rückstände gelten wie in der Finanzübersicht zum Stichtag des gewählten Zeitraums.

Solange der Bestand nicht eingerichtet ist, zeigt das Dashboard oben „Erste Schritte“: Immobilie, Einheit, Mieter, Mietvertrag und Mietforderungen. Der Fortschritt ergibt sich allein aus dem Datenbestand und braucht deshalb weder Schema noch eigenen Zustand. Die Liste verschwindet, sobald alle Schritte erledigt sind. Ein Schritt verlinkt nur, wenn seine Voraussetzung erfüllt ist. Betrachter sehen den Fortschritt ohne Links, weil nur Administratoren anlegen dürfen.

Die Finanzübersicht teilt Forderungen mit Rückständen, Zahlungen und Ausgaben in Tabs. Jeder Tab ist ein Link mit dem Parameter `ansicht` und funktioniert ohne JavaScript. Der Zeitraumfilter und die Formulare behalten den Tab. Erfasste Zahlungen und Ausgaben führen in ihren Tab. Buchen und Summen stehen über den Tabs. Forderungen, Rückstände und Ausgaben erscheinen als horizontal scrollbare Tabellen mit aufklappbaren Details. Betrag und Status stehen vorn, damit sie auch auf dem Smartphone ohne Scrollen sichtbar sind. Zahlungen bleiben wegen ihrer Zuordnungen Karten.

## Entscheidung zur Authentifizierung

Auth.js wurde für Passwortanmeldung mit persistenten, widerrufbaren Sitzungen geprüft. Der Credentials-Provider der stabilen NextAuth-Linie verlangt JWT-Sitzungen. Die Auth.js-Dokumentation überlässt dem Anwender zudem Passwortverwaltung und Ratenbegrenzung. Für diesen Funktionsumfang verwenden wir Better Auth mit Prisma-Adapter, Datenbanksitzungen, Passwortanmeldung, TOTP und Wiederherstellungscodes. Passwort-Hashing und Authentifizierungsprotokolle bleiben in der Bibliothek.

- [NextAuth Credentials](https://next-auth.js.org/providers/credentials)
- [Auth.js Credentials](https://authjs.dev/getting-started/authentication/credentials)
- [Better Auth Prisma](https://better-auth.com/docs/adapters/prisma)
- [Better Auth Zwei-Faktor-Plugin](https://better-auth.com/docs/plugins/2fa)
- [Prisma 7](https://docs.prisma.io/docs/guides/upgrade-prisma-orm/v7)
- [Next.js App Router](https://nextjs.org/docs/app/getting-started/installation)

## Stammdaten

Listen und Detailseiten prüfen die Sitzung und den zweiten Faktor vor dem Datenzugriff. Die Server Actions prüfen zusätzlich die Administratorrolle, validieren Formulardaten mit Zod und rufen die Fachservices auf. Betrachter haben Lesezugriff. Die Fachservices kapseln Transaktionen und Geschäftsregeln. Mutationen und zugehörige Auditereignisse werden gemeinsam festgeschrieben.

## Finanzen, private Dateien und Worker

Dashboard, Finanzübersicht und PDF-Berichte nutzen denselben Finanzservice. Der Server hält Geld in Decimal. Zeitabhängige Buchungen und Zuordnungen bewahren ihre Originalwerte. Dokumentmetadaten und Jobstatus liegen in PostgreSQL, Binärdateien in privaten Verzeichnissen. Der Worker übernimmt Jobs atomar, rendert isoliertes HTML und schreibt Ergebnisse nur für den noch gültigen Versuch fest. Außerdem erzeugt er Forderungen für den laufenden Monat einmal pro Berliner Kalendertag.

## Anwendung und PDF-Worker

```mermaid
flowchart TD
    Browser["Browser: Verträge, Finanzen und Dokumente"] --> App["Next.js: Seiten, Server Actions und Downloads"]
    App --> Auth["Better Auth: Sitzung und zweiter Faktor"]
    App --> Domain["Fachmodule: Verträge, Zahlungen, Dokumente"]
    Domain --> DB["Prisma / PostgreSQL: Daten, Forderungen und Aufträge"]
    Domain --> Storage["Privater Dateispeicher"]
    Worker["Separater PDF-Worker"] --> DB
    Worker --> Storage
```

## Immobilienbewertung

`src/modules/valuation/finance.ts` verbindet die bestehende monatliche Sollmietenberechnung mit Bewertungs- und Ausgabendaten. `write.ts` versioniert die Bewertungen in serialisierbaren Transaktionen. `market.ts` kapselt die Anbieter und den lokalen Cache. Die Berichtsqueue erhält beim Beauftragen einen unveränderlichen JSON-Snapshot. Der Worker rendert daraus ohne externen Abruf. Die fachliche KI-Auswertung nutzt die Schnittstelle `AI` in `src/modules/ai/provider.ts`. [Entscheidungen und Grenzen](VALUATION.md).

## ImmoRadar-Austausch

`src/modules/portfolio-transfer` validiert die zwei versionierten JSON-Formate. Die Portfolio-Zusammenfassung wird serverseitig nur für Administratoren ausgegeben. Importierte Kaufkandidaten werden mit eindeutiger UUID und unverändertem JSON-Payload versioniert gespeichert; die Übernahme verknüpft sie transaktional und idempotent mit einem Kaufprojekt. Der Gegencheck verwendet die vorhandene `acquisitionScenario`-Berechnung.
