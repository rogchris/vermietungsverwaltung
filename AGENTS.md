# AGENTS.md — Vermietungsverwaltung

## 1. Projektmission

Vermietungsverwaltung ist eine selbst hostbare Anwendung zur professionellen Verwaltung von Immobilien, Mietverhältnissen, Finanzen, Dokumenten, Kaufprojekten und Finanzierungsunterlagen.

Repository: `rogchris/vermietungsverwaltung`  
Hauptbranch: `main`  
Produktsprache: Deutsch  
Projektdokumentation: Deutsch und teilweise Englisch

Die Anwendung verarbeitet sensible personenbezogene, finanzielle und immobilienbezogene Informationen.

### Entwicklungsprioritäten

1. Sicherheit und Datenschutz
2. Finanzielle Korrektheit
3. Datenintegrität und historische Nachvollziehbarkeit
4. Stabilität und Wiederherstellbarkeit
5. Wartbarkeit und Testbarkeit
6. Professionelle Benutzerführung
7. Performance und gezielte Erweiterungen

Bestehende Geschäftsregeln und Sicherheitsmechanismen haben Vorrang vor schneller Implementierung.

Die Anwendung soll als professionelles Softwareprojekt und überzeugende technische Referenz weiterentwickelt werden.

## 2. Technologie-Stack

Verifizierter Repository-Stand vom 30.11.2026:

- Next.js 16.4.5 mit App Router
- React 19.3.1
- TypeScript 5.9.3
- Node.js 24
- npm 11
- PostgreSQL
- Prisma 7.10.1 mit PostgreSQL-Adapter
- Better Auth 1.7.18
- Zod 4
- Tailwind CSS 4
- Lucide React
- Playwright und pdf-lib
- Vitest
- Docker und Docker Compose
- Caddy
- ClamAV
- Restic
- GitHub Actions

Maßgeblich für aktuelle Versionen sind `package.json`, `package-lock.json` und `.node-version`.

### Abhängigkeitsregeln

- Direkte Paketversionen exakt festlegen.
- Lockdatei gemeinsam mit Abhängigkeiten aktualisieren.
- Keine unnötigen Bibliotheken hinzufügen.
- Keine automatischen Major-Upgrades ohne fachliche Begründung.
- Framework- und Sicherheitsupdates auf Kompatibilität prüfen.
- Bestehende Architektur nicht ohne nachgewiesenen Bedarf austauschen.

Keine Einführung von Supabase, externen Backend-Diensten, Microservices oder zusätzlichen State-Management-Frameworks ohne begründete Architekturentscheidung.

## 3. Architektur

Die Anwendung folgt einem modularen Monolithen mit separatem Hintergrundworker.

```text
Browser
   |
Next.js App Router
   |
Server Actions / Route Handler
   |
Authentifizierung / Autorisierung
   |
Fachmodule
   |
Prisma / PostgreSQL
   |
Privater Dateispeicher

Separater Worker
   |
PostgreSQL-Auftragsverwaltung
   |
PDF-Erstellung / Forderungsläufe
```

### Verantwortlichkeiten

- `src/app`: HTTP, Seiten, Server Actions und Orchestrierung.
- `src/modules`: fachliche Regeln, Services, Berechnungen und Validierung.
- `src/lib`: technische Infrastruktur und gemeinsam verwendete Hilfsfunktionen.
- `src/components`: wiederverwendbare UI-Komponenten.
- `prisma`: Datenbankschema und Migrationen.
- `worker`: Hintergrundverarbeitung.
- `scripts`: administrative und technische Hilfsprogramme.
- `infra`: Deployment, Monitoring und Datensicherung.
- `tests`: automatisierte Qualitätssicherung.
- `docs`: technische und fachliche Dokumentation.

### Architekturregeln

- Geschäftslogik gehört in Fachmodule, nicht in React-Komponenten.
- Server Actions orchestrieren und validieren.
- Datenbankzugriffe serverseitig ausführen.
- Berechnungen nicht parallel in UI, API und Berichten implementieren.
- Bestehende Fachservices wiederverwenden.
- Authentifizierungs- und Autorisierungslogik zentral halten.
- Servergeheimnisse und Datenbankzugänge niemals in Client-Bundles aufnehmen.
- Abstraktionen nur bei tatsächlichem Bedarf einführen.

## 4. Repository-Navigation

### Fachmodule

| Verzeichnis | Verantwortlichkeit |
|---|---|
| `src/modules/authentication` | Anmeldung, MFA, Berechtigungen |
| `src/modules/properties` | Immobilien |
| `src/modules/rental-units` | Mieteinheiten |
| `src/modules/tenants` | Mieter |
| `src/modules/leases` | Mietverträge und Mietkonditionen |
| `src/modules/stammdaten` | Übergreifende Stammdatenlogik |
| `src/modules/finance` | Forderungen, Zahlungen und Finanzberichte |
| `src/modules/financing` | Finanzierung und Tilgungsberechnung |
| `src/modules/acquisition` | Kaufprojekte und Szenarien |
| `src/modules/bank-package` | Bankmappen und Berichtssnapshots |
| `src/modules/documents` | Private Dokumente |
| `src/modules/reports` | PDF-Aufträge und Berichte |
| `src/modules/dashboard` | Zusammengefasste Kennzahlen |

### Infrastruktur

- `prisma/schema.prisma`
- `prisma/migrations/`
- `prisma.config.ts`
- `worker/reports.ts`
- `worker/bank-attachments.mjs`
- `Dockerfile`
- `compose.yaml`
- `compose.production.yaml`
- `infra/Caddyfile`
- `infra/backup/`
- `infra/monitor.sh`
- `infra/postgres/init.sh`
- `.github/workflows/verify.yml`

Vor Änderungen die betroffenen Dateien und vorhandenen Tests lesen.

## 5. Verbindliche Dokumentation

| Dokument | Verantwortungsbereich |
|---|---|
| `README.md` | Projektübersicht und Einstieg |
| `README.en.md` | Englische Projektbeschreibung |
| `docs/ARCHITECTURE.md` | Architekturentscheidungen |
| `docs/DATABASE.md` | Datenmodell |
| `docs/SECURITY.md` | Sicherheitsregeln |
| `docs/FINANCE.md` | Finanzielle Geschäftsregeln |
| `docs/ACQUISITION.md` | Ankauf und Finanzierung |
| `docs/BANK_PACKAGE.md` | Bankmappen und Snapshots |
| `docs/BACKUP_RESTORE.md` | Datensicherung und Wiederherstellung |
| `docs/DEPLOYMENT.md` | Betriebsumgebung |
| `docs/TESTING.md` | Testverfahren |
| `docs/DEMO.md` | Demonstrationsumgebung |
| `docs/IMPLEMENTATION_STATUS.md` | Implementierungs- und Abnahmestand |

Vor fachlichen Änderungen die entsprechende Dokumentation berücksichtigen.

Bei Widersprüchen aktuelle Implementierung, Tests und dokumentierte Entscheidungen vergleichen.

Historische Prüfresultate sind kein Nachweis für den aktuellen Produktionszustand.

## 6. Datenbank und Migrationen

PostgreSQL ist die maßgebliche Datenquelle.

Prisma definiert das relationale Datenmodell. Versionierte SQL-Migrationen enthalten zusätzliche fachliche Constraints und Regeln.

### Grundregeln

- Datenbankänderungen ausschließlich über nachvollziehbare Migrationen.
- Bereits angewendete Migrationen nicht nachträglich verändern.
- Keine unkontrollierten Änderungen über `prisma db push`.
- Keine produktiven Datenbank-Resets.
- Fremdschlüssel und Datenbank-Constraints respektieren.
- Fachlich zusammengehörige Änderungen transaktional ausführen.
- Datenbank- und Anwendungsebene gemeinsam berücksichtigen.
- Bestehende Daten bei Schemaänderungen erhalten.
- Bei Migrationen Vorwärtskompatibilität, Datenübernahme und Rückfallstrategie prüfen.

Die vorhandenen SQL-Migrationen enthalten unter anderem Regeln für:

- Stammdaten
- Überschneidende Mietverträge
- Finanzbuchungen
- Dokumente und Berichte
- Betriebsfunktionen
- Ankaufsszenarien
- Unveränderliche Bankmappen-Snapshots

Bestehende SQL-Constraints nicht durch ausschließlich clientseitige Prüfungen ersetzen.

## 7. Authentifizierung und Autorisierung

Die Anwendung verwendet Better Auth mit Prisma-Adapter und persistenten Datenbanksitzungen.

### Sicherheitsmodell

- Keine öffentliche Registrierung.
- Administratorerstellung über den vorgesehenen Terminalbefehl.
- Verpflichtende Mehrfaktor-Authentifizierung für den Arbeitsbereich.
- TOTP und Wiederherstellungscodes.
- Serverseitig überprüfte Sitzungen.
- Widerrufbare Datenbanksitzungen.
- Administratoren mit Schreibberechtigung.
- Betrachter mit entsprechendem Lesezugriff.

### Verbindliche Regeln

- Jede geschützte Seite vor dem Datenzugriff autorisieren.
- Jede Server Action und jeden Route Handler eigenständig absichern.
- Schreiboperationen nur mit erforderlicher Rolle zulassen.
- Eine vorhandene Sitzung allein reicht nicht aus, wenn die MFA-Bestätigung fehlt.
- Passwortsitzungen dürfen nicht nachträglich ohne Faktorbestätigung privilegiert werden.
- Keine selbst entwickelte Passwort-Hashing- oder Tokenimplementierung.
- Keine Passwörter, Tokens, MFA-Secrets oder Wiederherstellungscodes protokollieren.
- Bestehende Ratenbegrenzung erhalten.
- Wiederherstellungscodes vertraulich behandeln.
- Geschützte Antworten mit `Cache-Control: private, no-store` ausliefern.
- Clientseitige Rollenanzeigen ersetzen keine serverseitige Autorisierung.

Änderungen an Authentifizierung, MFA, Sitzungen und Rollen benötigen gezielte negative Sicherheitstests.

Die Anwendung nicht ohne Prüfung als mandantenfähiges SaaS-System behandeln. Rollenbasierter Zugriff allein garantiert keine vollständige Mandantentrennung.

## 8. Stammdaten und Mietverträge

Immobilien, Einheiten, Mieter und Verträge besitzen fachliche Beziehungen, die geschützt werden müssen.

### Regeln

- Keine unkontrollierte Löschung historisch referenzierter Stammdaten.
- Archivierung und Löschung fachlich unterscheiden.
- Vertragsparteien vollständig berücksichtigen.
- Mehrere Mieter eines Vertrags unterstützen.
- Historische Mietkonditionen erhalten.
- Mietvertragsüberschneidungen entsprechend den bestehenden Regeln verhindern.
- Änderungen an Mietkonditionen nicht rückwirkend auf vorhandene Forderungen übertragen.
- Bestehende Referenzen zwischen Verträgen, Forderungen, Zahlungen und Dokumenten schützen.
- Berücksichtigung der Aufbewahrungspflichten vor Anonymisierung.
- Keine rechtliche Vollständigkeit oder automatische DSGVO-Konformität behaupten.

Mutationen und zugehörige Auditereignisse müssen entsprechend der bestehenden Architektur gemeinsam festgeschrieben werden.

## 9. Finanzielle Geschäftsregeln

Maßgeblich:

- `docs/FINANCE.md`
- `src/modules/finance/calculation.ts`
- `src/modules/finance/service.ts`
- `src/modules/finance/report.ts`
- `src/modules/leases/`

### Geldbeträge

- PostgreSQL NUMERIC und Prisma Decimal verwenden.
- Kein JavaScript-Floating-Point für fachliche Geldberechnungen verwenden.
- Keine implizite Umwandlung von Decimal zu Number innerhalb kritischer Berechnungen.
- Kaufmännische Rundung entsprechend den dokumentierten Regeln.
- Geldformatierung von Geldberechnung trennen.
- Ungültige Finanzwerte nicht als Null interpretieren.

### Mietforderungen

- Forderungen nach Vertrag, Monat, Art und Revision verwalten.
- Höchstens eine aktive Revision pro fachlicher Kombination.
- Erneute Forderungsläufe müssen idempotent bleiben.
- Historische Forderungssnapshots erhalten.
- Teilmonate und Konditionswechsel anhand tatsächlicher Kalendertage berechnen.
- Einzelbestandteile entsprechend der bestehenden HALF_UP-Regel runden.
- Fälligkeit in kurzen Monaten korrekt begrenzen.
- Einzugsdatum bei späterem Mietbeginn berücksichtigen.

### Zahlungen

- Tatsächliches Eingangsdatum berücksichtigen.
- Teilzahlungen ermöglichen.
- Zahlungen nachvollziehbar mehreren Forderungen desselben Objekts zuordnen.
- Überschüsse als unverteiltes Guthaben erhalten.
- Überbuchungen verhindern.
- Gleichzeitige Zuordnungen transaktional absichern.
- Ungültige Teiloperationen vollständig zurückrollen.

### Stornos und Korrekturen

- Historische Buchungen nicht einfach überschreiben oder löschen.
- Originalbetrag, Datum und Begründung erhalten.
- Zahlungsstornos lösen aktive Zuordnungen.
- Forderungskorrekturen über Storno und Ersatzrevision durchführen.
- Keine Korrektur bei entgegenstehenden aktiven Zahlungszuordnungen.

### Auswertungen

Soll, Ist, offene Forderungen, Rückstände, Guthaben und Cashflow sind unterschiedliche Kennzahlen.

- Berichtszeitraum und Stichtag eindeutig behandeln.
- Dashboard, Finanzübersicht und PDF-Berichte verwenden gemeinsame fachliche Berechnungen.
- Geplante und tatsächliche Zahlungen nicht vermischen.
- Keine erfundenen oder ungeprüften Finanzkennzahlen ausgeben.
- Bei fehlender Berechnungsgrundlage keinen irreführenden Zahlenwert anzeigen.

## 10. Kalender und Zeitlogik

Die Anwendung verwendet für fachliche Kalenderdaten Europe/Berlin.

- Kalenderdaten nicht unbeabsichtigt als UTC-Zeitpunkte interpretieren.
- PostgreSQL-Datentyp `date` für reine Kalendertage berücksichtigen.
- Monatsgrenzen, kurze Monate und Schaltjahre testen.
- Fälligkeit und tatsächliches Zahlungsdatum unterscheiden.
- Sommerzeit bei zeitabhängigen Hintergrundprozessen berücksichtigen.
- Systemzeit in Tests kontrollierbar halten.

## 11. Ankauf und Finanzierung

Maßgeblich:

- `docs/ACQUISITION.md`
- `src/modules/acquisition/`
- `src/modules/financing/amortization.ts`

Kaufprojekte verwenden unabhängige Szenarien:

- Konservativ
- Basis
- Optimistisch

### Regeln

- Szenarioannahmen getrennt speichern.
- Annahmenstand und Quellenhinweise erhalten.
- Geschätzte und belegte Werte unterscheiden.
- Keine unbegründeten Standardwerte für Kaufnebenkosten als verbindliche Tatsachen ausgeben.
- Kaufpreis, Erwerbsnebenkosten, Eigenkapital und Darlehen getrennt behandeln.
- Finanzierungsbedarf und Finanzierungslücke eindeutig berechnen.
- Leerstand und Mietausfall nicht doppelt berücksichtigen.
- Operativen Cashflow und Cashflow nach Finanzierung unterscheiden.
- Anschlussfinanzierungen nicht als zusätzlichen ursprünglichen Kapitalzufluss behandeln.
- Sondertilgungen auf verbleibende Restschuld begrenzen.
- Keine negativen Restschulden erzeugen.
- Renditen ohne gültigen Nenner als nicht berechenbar kennzeichnen.
- Bestehende Ankaufskalkulation wiederverwenden.

Die Bestandsübernahme eines Kaufprojekts muss transaktional und gegen doppelte Immobilienerstellung geschützt bleiben.

Die Anwendung stellt Planungsrechnungen bereit. Sie garantiert keine Finanzierung, Rendite oder Kreditentscheidung.

## 12. Bankmappen und unveränderliche Snapshots

Maßgeblich:

- `docs/BANK_PACKAGE.md`
- `src/modules/bank-package/service.ts`
- `src/modules/bank-package/snapshot.ts`
- `src/modules/bank-package/content.ts`
- `src/modules/bank-package/attachments.ts`
- `worker/bank-attachments.mjs`

Die Bankmappe ist eine versionierte Planungs- und Prüfunterlage.

### Snapshot-Regeln

- Jeder Auftrag speichert einen eingefrorenen Datenstand.
- Versionsnummern beziehen sich auf das Kaufprojekt.
- Bestehende Snapshots sind unveränderlich.
- Snapshot-Formatversionen erhalten.
- Neue Berichte nicht aus nachträglich verändertem Live-Datenbestand rendern.
- Spätere Änderungen dürfen alte Versionen nicht rückwirkend verändern.
- Produktive Datenbank-Schutzmechanismen gegen Änderungen und Löschung erhalten.

### Herkunft und Nachweise

Die Anwendung unterscheidet:

- Belegt
- Vom Nutzer angegeben
- Geschätzt
- Berechnet

Eine ausdrückliche Dokumentzuordnung ist keine unabhängige inhaltliche Dokumentenprüfung.

Fehlende Unterlagen und Annahmen sichtbar kennzeichnen.

### PDF und Anlagen

- Dateien gegen gespeicherte Größe und SHA-256 prüfen.
- Bestehende Anlagenlimits und Zeitlimits erhalten.
- PDF-Versionen dem berechtigten Auftraggeber zuordnen.
- Originale unabhängig vom zusammengeführten PDF verfügbar halten.
- Keine Erhaltung digitaler Signaturen oder interaktiver Formularfunktionen behaupten, wenn nur sichtbare Seiten übernommen werden.
- Abweichende Dateien nicht stillschweigend austauschen.

Änderungen müssen durch Snapshot-, Berechnungs-, Berechtigungs- und PDF-Regressionstests abgesichert werden.

## 13. Dokumente und privater Dateispeicher

Maßgeblich:

- `src/modules/documents/service.ts`
- `src/modules/documents/inspection.ts`
- `docs/SECURITY.md`

Dokumentmetadaten befinden sich in PostgreSQL. Binärdateien liegen im privaten Dateispeicher.

### Upload-Regeln

- Anfragegröße begrenzen.
- Dateityp und Dateisignatur prüfen.
- Dateinamen nicht als vertrauenswürdige Speicherpfade verwenden.
- Zufällige interne Speichernamen verwenden.
- Pfadmanipulation verhindern.
- Datei und fachliche Zuordnung autorisieren.
- Fehlerhafte Dateien kontrolliert ablehnen.
- Dateien nicht öffentlich bereitstellen.
- Produktionsanforderungen an ClamAV nicht deaktivieren oder stillschweigend umgehen.

### Download-Regeln

- Gültige Sitzung serverseitig prüfen.
- Objektbezogene Autorisierung berücksichtigen.
- Geschützte Antworten nicht öffentlich zwischenspeichern.
- Keine internen Dateipfade oder vertraulichen Metadaten offenlegen.

Veröffentlichte Dokumentdateien müssen entsprechend dem Backup- und Snapshot-Konzept unveränderlich bleiben.

Datenbankeinträge und physische Dateien dürfen nicht unkontrolliert auseinanderlaufen.

## 14. Hintergrundworker und PDF-Erstellung

Zentrale Dateien:

- `worker/reports.ts`
- `src/modules/reports/jobs.ts`
- `src/modules/reports/queue.ts`
- `src/modules/reports/pdf.ts`

Der Worker verarbeitet PDF-Aufträge und führt geplante Forderungsläufe durch.

### Anforderungen

- Atomare Auftragsübernahme erhalten.
- Gleichzeitige Verarbeitung desselben Auftrags verhindern.
- Ergebnisse nur für den noch gültigen Verarbeitungsversuch festschreiben.
- Wiederholungen und endgültige Fehler unterscheiden.
- Fehlgeschlagene Jobs nicht als abgeschlossen markieren.
- Bestehende Zeit- und Ressourcenlimits beachten.
- Keine unbegrenzten Wiederholungsversuche.
- PDF-Erstellung mit isoliertem HTML erhalten.
- Ungeprüfte externe Ressourcen nicht während des Renderings laden.
- Keine vertraulichen Inhalte in Worker-Logs ausgeben.

Forderungsläufe verwenden den Berliner Kalendertag und müssen bei wiederholter Ausführung idempotent bleiben.

Bei Änderungen sowohl den normalen Ablauf als auch doppelte Auftragsübernahme, Fehler und Wiederholungen prüfen.

## 15. Auditprotokoll und Datenschutz

Relevante Änderungen müssen nachvollziehbar bleiben.

Auditdaten entsprechend der bestehenden Architektur speichern:

- Aktion
- Akteur
- Entitätstyp
- Referenz
- Zugehöriger Zeitpunkt

Keine Passwörter, Tokens, Dokumenteninhalte oder unnötigen personenbezogenen Informationen protokollieren.

### Datenschutzregeln

- Keine echten Mieterdaten in Git, Tests, Seeds oder Demo-Umgebungen.
- Keine produktiven Dokumente an externe KI-Dienste übertragen.
- Keine vertraulichen Suchparameter in Zugriffslogs speichern.
- Datenexporte entsprechend den vorhandenen Rollenregeln absichern.
- Zugangsdaten nicht in fachliche Datenexporte aufnehmen.
- Anonymisierung nur über nachvollziehbare, ausdrücklich bestätigte Prozesse.
- Historische Vertrags- und Finanzreferenzen erhalten.
- Aufbewahrungsregeln nicht automatisch erfinden.

Sicherheitsmechanismen unterstützen Datenschutz, stellen aber keine automatische rechtliche Zertifizierung dar.

## 16. Backup und Disaster Recovery

Maßgeblich:

- `docs/BACKUP_RESTORE.md`
- `infra/backup/backup.sh`
- `infra/backup/restore.sh`
- `infra/backup/verify.sh`
- `scripts/backup-drill.ts`
- `scripts/check-storage.ts`

Das vorgesehene Backup-Konzept umfasst:

- PostgreSQL-Dump
- Archiv der privaten Dateien
- SHA-256-Prüfsummen
- Verschlüsselte externe Sicherung mit Restic
- systemd-Dienst und Timer
- Isolierte Wiederherstellungsprüfung

### Verbindliche Regeln

- Datenbank und private Dateien gemeinsam berücksichtigen.
- Vorhandene Backup-Reihenfolge und Datei-Unveränderlichkeit erhalten.
- Verschlüsselung nicht aus Komfortgründen entfernen.
- Restic-Schlüssel und Anwendungsgeheimnisse getrennt aufbewahren.
- Keine Geheimnisse im Repository ablegen.
- Restore ausschließlich in ausdrücklich vorgesehenen isolierten Zielumgebungen testen.
- Bestehende Datenbanken und Dateiverzeichnisse nicht überschreiben.
- Wiederhergestellte Dokumente anhand ihrer Prüfsummen kontrollieren.
- Datenbanksicherung nicht mit fachlichem TAR-Export gleichsetzen.
- Kein automatisches Pruning ohne bestätigte Aufbewahrungsstrategie.

Vorhandene Backup-Skripte belegen nicht, dass tatsächlich regelmäßige externe Backups eingerichtet oder erfolgreich wiederhergestellt wurden.

Produktive Sicherungs- und Restore-Vorgänge benötigen ausdrückliche Freigabe.

## 17. Designsystem und Benutzerführung

Die Oberfläche soll einer professionellen Immobilien- und Verwaltungssoftware entsprechen.

### Designregeln

- Bestehende Tailwind-Konventionen und UI-Komponenten wiederverwenden.
- Einheitliche Abstände, Typografie, Tabellen und Formularzustände.
- Keine zweite unabhängige Designbibliothek einführen.
- Keine unnötigen dekorativen Effekte.
- Finanzkennzahlen klar und nachvollziehbar darstellen.
- Tabellen bei kleinen Bildschirmen kontrolliert anpassen.
- Mobile Darstellung ebenso prüfen wie Desktop.
- Fehlermeldungen verständlich und handlungsorientiert formulieren.
- Ladezustände, leere Datenbestände und Fehler unterscheiden.
- Gefährliche Aktionen ausdrücklich bestätigen.
- Tastaturnavigation und zugängliche Beschriftungen berücksichtigen.
- Fachliche Begriffe innerhalb der Anwendung konsistent verwenden.

Vorhandene Browserprüfungen berücksichtigen insbesondere 375, 768 und 1440 Pixel.

Kein vollständiges Redesign ohne ausdrücklichen Auftrag.

## 18. Entwicklungsworkflow

### Vor Änderungen

1. Auftrag und fachliches Ziel verstehen.
2. Git-Status kontrollieren.
3. Bestehende Implementierung untersuchen.
4. Relevante Dokumentation und Tests lesen.
5. Betroffene Datenflüsse und Berechtigungen identifizieren.
6. Bei größeren Änderungen einen kompakten Implementierungsplan erstellen.

### Während der Entwicklung

- Kleinste sinnvolle Änderung bevorzugen.
- Vorhandene Geschäftslogik wiederverwenden.
- Keine fachfremden Refactorings.
- TypeScript Strict respektieren.
- Externe Eingaben mit Zod validieren.
- Unbekannte Fehler nicht pauschal unterdrücken.
- Transaktionen und Datenbank-Constraints respektieren.
- Tests im selben Arbeitsschritt ergänzen.
- Neue Abhängigkeiten begründen.
- Bestehende Nutzeränderungen nicht verwerfen.

### Nach Änderungen

- Relevante Tests ausführen.
- Git-Diff kontrollieren.
- Sicherheit und Datenintegrität bewerten.
- Dokumentation bei tatsächlichen Änderungen aktualisieren.
- Offene Risiken und nicht ausgeführte Prüfungen benennen.

## 19. Qualitätsprüfungen

### Installation und Initialisierung

```bash
npm ci
npm run db:generate
```

### Statische und fachliche Prüfungen

```bash
npm run db:validate
npm run lint
npm run typecheck
npm test
```

### PostgreSQL-Integration

```bash
npm run test:integration
```

### Browser und Produktionsbuild

```bash
npx playwright install chromium
npm run build
npm run test:e2e
```

### Abhängigkeitssicherheit

```bash
npm audit
npm audit --omit=dev
```

### Migrationsprüfung

```bash
npm run db:status
```

Vor Datenbankbefehlen sicherstellen, dass `DATABASE_URL` auf die ausdrücklich vorgesehene Umgebung verweist.

`npm run db:deploy` nur bei bestätigtem Ziel verwenden.

### Testumgebungen

Automatisierte Integrations- und Browsertests verwenden:

- Separate Datenbank `vermietung_test`
- Synthetische Daten
- Temporäre Konten
- Eigenes Better-Auth-Testgeheimnis
- Isolierte Dateiverzeichnisse

Keine Verwendung produktiver Datenbanken oder persönlicher Administratorkonten.

Bestehende Sicherheitsprüfungen der Test-Fixtures nicht umgehen.

### Teststruktur

- `tests/unit/`: unabhängige Geschäftslogik.
- `tests/integration/`: Datenbank, fachliche Beziehungen und Services.
- `tests/e2e/`: vollständige Browserabläufe.
- `tests/support/`: synthetische Fixtures.

Bei sicherheitskritischen Änderungen zusätzlich negative Tests ergänzen.

Vor einem Meilenstein sämtliche vorgesehenen Prüfungen durchführen oder Einschränkungen dokumentieren.

Keine erfolgreichen Prüfungen behaupten, die nicht tatsächlich ausgeführt wurden.

## 20. CI und Git

Die Pipeline befindet sich in:

`.github/workflows/verify.yml`

Sie prüft unter anderem:

- Reproduzierbare npm-Installation
- Prisma-Client-Generierung
- ESLint
- TypeScript
- Unit-Tests
- PostgreSQL-Migrationen
- Integrationsprüfungen
- Produktionsbuild
- Playwright-Browserprüfungen

Bestehende CI-Sicherheitsmaßnahmen erhalten:

- Begrenzte Workflow-Berechtigungen
- Gepinnte GitHub Actions
- Keine persistenten Checkout-Zugangsdaten
- Synthetische Testzugänge
- Getrennte Datenbankumgebung

### Git-Regeln

- Kleine, fachlich nachvollziehbare Commits.
- Aussagekräftige Commit-Nachrichten.
- Separate Branches für größere Änderungen.
- Keine unaufgeforderten direkten Pushes auf `main`.
- Kein Force-Push ohne ausdrückliche Freigabe.
- Keine Zugangsdaten oder privaten Dateien committen.
- Keine generierten Testartefakte unnötig versionieren.

## 21. Deployment und Infrastruktur

Das Projekt besitzt eine vorbereitete Self-Hosting-Infrastruktur.

Relevante Komponenten:

- Next.js-Anwendung
- Separater Worker
- PostgreSQL
- Privater Dateispeicher
- Caddy
- ClamAV
- Backup- und Monitoring-Skripte

### Betriebsregeln

- Produktions- und Entwicklungsumgebungen getrennt behandeln.
- Anwendungsrolle und Migrationsrolle nicht zusammenlegen.
- PostgreSQL nicht unnötig öffentlich erreichbar machen.
- Geheimnisse außerhalb des Repositorys verwalten.
- Dateispeicher und Datenbank über persistente Volumes erhalten.
- Healthchecks und Worker-Verfügbarkeit berücksichtigen.
- Produktionskonfiguration nicht durch unsichere Testwerte ersetzen.
- Keine laufenden Systeme ohne Freigabe neu starten.
- Keine produktiven Volumes löschen.
- Keine Ports, Firewalls oder DNS-Einträge eigenmächtig ändern.

Ein erfolgreicher lokaler Build oder Compose-Start stellt keine Produktionsfreigabe dar.

## 22. Berechtigungen für Agenten

### Eigenständig erlaubt

- Repository analysieren.
- Beauftragte lokale Codeänderungen durchführen.
- Tests schreiben und ausführen.
- Isolierte Testdatenbanken verwenden.
- Dokumentation aktualisieren.
- Technische Risiken identifizieren.
- Änderungen überprüfen.
- Architekturentscheidungen vorbereiten.

### Ausdrückliche Freigabe erforderlich

- Produktive Deployments
- Produktive Datenbankmigrationen
- Löschung oder Änderung echter Mieterdaten
- Änderungen an produktiven Zugriffsrechten
- Änderungen an Secrets oder Authentifizierungskonfiguration
- Backup- und Restore-Aktionen an produktiven Systemen
- Infrastruktur- und DNS-Änderungen
- Veröffentlichung sensibler Informationen
- Kostenpflichtige externe Dienste
- Destruktive Git- oder Docker-Operationen
- Unaufgeforderte Releases

Bei Unsicherheit keine destruktive Aktion ausführen.

## 23. Projektentwicklung und Portfolioqualität

Die Vermietungsverwaltung ist auch eine technische Referenz.

Daher:

- Verständliche, nachvollziehbare Architektur bevorzugen.
- Entscheidungen und Alternativen bei wesentlichen Änderungen dokumentieren.
- Komplexität nicht künstlich erhöhen.
- Keine generischen KI-Marketingformulierungen verwenden.
- Keine erfundenen Technologien, Prüfresultate oder Produktionsreferenzen angeben.
- Deutsche und englische README bei relevanten Änderungen konsistent halten.
- Demo-Daten vollständig synthetisch halten.
- Keine persönlichen Nutzerinformationen in öffentlichen Beispielen veröffentlichen.
- Implementierte Funktionen von geplanten Erweiterungen unterscheiden.

Qualität entsteht durch korrekte Geschäftslogik, Sicherheit, Tests und nachvollziehbare Entscheidungen, nicht durch möglichst viele Frameworks.

## 24. Implementierungsstand und Meilensteine

Den tatsächlichen Projektstand in `docs/IMPLEMENTATION_STATUS.md` pflegen.

Bei neuen Aufgaben:

- Bestehenden Meilenstein berücksichtigen.
- Abhängigkeiten zu bisherigen Funktionen prüfen.
- Kritische Fehler vor funktionalem Ausbau bearbeiten.
- Neue Fachphasen nach Prüfung des vorherigen Meilensteins beginnen.
- Dokumentierte Prüfgrenzen erhalten.
- Keine produktive Betriebsbereitschaft ohne Nachweis behaupten.

### Prioritäten für neue Maßnahmen

- P0: Sicherheitsvorfälle und akute Datenverlustrisiken
- P1: Finanzielle Korrektheit und Datenintegrität
- P2: Zuverlässigkeit und Alltagstauglichkeit
- P3: Funktionserweiterungen
- P4: Komfort und optische Optimierungen

Die AGENTS.md enthält dauerhafte Regeln. Temporäre Aufgaben und aktuelle Testergebnisse gehören in die Projektdokumentation.

## 25. Abschlussbericht

Jede abgeschlossene Entwicklungsaufgabe erhält einen kompakten Bericht mit:

1. Aufgabenstellung und Ergebnis
2. Geänderten Dateien
3. Wichtigen Architekturentscheidungen
4. Auswirkungen auf Daten und Sicherheit
5. Tatsächlich ausgeführten Prüfungen
6. Offenen Risiken und Einschränkungen
7. Branch und Commit, sofern vorhanden

Statusbegriffe eindeutig verwenden:

- Implementiert
- Getestet
- Verifiziert
- Nicht geprüft
- Blockiert

Bei einer fehlgeschlagenen Prüfung Ursache, Auswirkungen und nächsten sinnvollen Schritt dokumentieren.

## 26. Definition of Done

Eine Änderung ist abgeschlossen, wenn:

- Der konkrete Auftrag erfüllt wurde.
- Bestehende Geschäftsregeln weiterhin gelten.
- Historische Finanzdaten geschützt bleiben.
- Authentifizierung und Autorisierung erhalten bleiben.
- Datenbankintegrität sichergestellt ist.
- Relevante Regressionstests ausgeführt wurden.
- Keine unnötigen Abhängigkeiten entstanden sind.
- Dokumentation bei Bedarf aktualisiert wurde.
- Offene Risiken nachvollziehbar dokumentiert wurden.

**Leitprinzip:** Eine verlässliche Verwaltungssoftware entwickeln, deren finanzielle Ergebnisse, technische Entscheidungen und Sicherheitsmechanismen jederzeit nachvollziehbar sind.
