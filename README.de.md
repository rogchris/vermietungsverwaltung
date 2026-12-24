[![CI](https://github.com/rogchris/vermietungsverwaltung/actions/workflows/verify.yml/badge.svg)](https://github.com/rogchris/vermietungsverwaltung/actions/workflows/verify.yml)
[![Node.js 24](https://img.shields.io/badge/Node.js-24-339933?logo=nodedotjs&logoColor=white)](.node-version)
[![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-4169E1?logo=postgresql&logoColor=white)](https://www.postgresql.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9.3-3178C6?logo=typescript&logoColor=white)](package.json)

# Vermietungsverwaltung

Der lokale Datenaustausch mit ImmoRadar und die Versionierung beider JSON-Formate sind in [docs/IMMORADAR_TRANSFER.md](docs/IMMORADAR_TRANSFER.md) beschrieben.

[English](README.md)

Mit der Vermietungsverwaltung kann ich Mietverträge, monatliche Forderungen, Zahlungen und die dazugehörigen Dokumente an einer Stelle verwalten. In der Demo habe ich eine Monatsmiete von 900 € und eine Teilzahlung von 600 € eingetragen. Im PDF-Bericht sieht man dann, dass noch 300 € offen sind.

**[Demo mit fiktiven Daten lokal ausprobieren](docs/DEMO.md)**

Die Anleitung führt von der ersten Monatsforderung über die Teilzahlung bis zum PDF-Bericht. Für den lokalen Start brauchst du Node.js, npm und PostgreSQL.

## Funktionen

- Zeigt erledigte Reparaturen und Instandhaltungsausgaben samt verknüpften Belegen im Reparaturarchiv jeder Einheit.
- Zeigt im Dashboard Kennzahlen und offene Aufgaben. Neue Nutzer führt eine Checkliste „Erste Schritte“ durch die Einrichtung.
- Gleicht EUR-Zahlungseingänge per CSV-Vorschau mit offenen Forderungen ab. [Bankabgleich](docs/FINANCE.md#bankabgleich-per-csv)
- Verwaltet Immobilien, Einheiten und Mietvertragsparteien und hält frühere Mietkonditionen fest.
- Erzeugt Monatsforderungen aus den gültigen Mietkonditionen und erfasst Teilzahlungen und Ausgaben. [Finanzregeln](docs/FINANCE.md)
- Erstellt die jährliche Nebenkostenabrechnung je Mietverhältnis: Kostenarten nach BetrKV, Verteilerschlüssel je Objekt, Heizkosten laut Messdienst, Festschreiben mit Buchung von Nachzahlung oder Guthaben und PDF. Die Prüfansicht vergleicht Vorjahreskosten, verknüpfte Belege und Heizkosten. Verbrauchsabrechnung aus Zählerständen ist nicht enthalten. [Finanzregeln](docs/FINANCE.md#nebenkostenabrechnung)
- Legt hochgeladene Dokumente im privaten Dateispeicher ab. Ein separater Worker verarbeitet PDF-Berichtsaufträge.
- Berechnet Ankaufsszenarien und stellt eine Bankmappe zusammen. [Ankauf](docs/ACQUISITION.md) · [Bankmappe](docs/BANK_PACKAGE.md)

Next.js und TypeScript bilden die Oberfläche und die serverseitigen Aktionen. Prisma und PostgreSQL speichern Fachdaten und Berichtsaufträge. [Architektur](docs/ARCHITECTURE.md) · [Datenbank](docs/DATABASE.md)

## Lokal starten

Benötigt werden die Node.js-Version aus `.node-version`, npm 11 und PostgreSQL 17. Docker Compose kann die lokale Datenbank starten.

1. `.env.example` nach `.env` kopieren. Ein eigenes Datenbankpasswort, die passende `DATABASE_URL` und ein separates zufälliges `BETTER_AUTH_SECRET` mit mindestens 32 Zeichen setzen. Sonderzeichen im Datenbankpasswort für die URL kodieren.
2. `docker compose up -d --wait postgres` ausführen oder eine separate lokale PostgreSQL-Datenbank verwenden.
3. `npm ci`, `npm run db:generate` und `npm run db:deploy` ausführen.
4. Mit `npm run admin:create` ein lokales Testkonto anlegen.
5. `npm run dev -- --hostname 127.0.0.1` starten. Unter [localhost:3000](http://localhost:3000) anmelden und den zweiten Faktor einrichten.
6. Für PDF-Berichte in einem zweiten Terminal `npm run worker` starten. Die Voraussetzungen für Chromium und PDF-Exporte beschreiben die Anleitungen. [Tests](docs/TESTING.md) · [Deployment](docs/DEPLOYMENT.md)

## Tests und Betrieb

Nach der Prisma-Generierung `npm run lint`, `npm run typecheck` und `npm test` ausführen. Integrations- und Browsertests verwenden eine separate Testdatenbank und synthetische Daten. [Testanleitung](docs/TESTING.md)

Für Demos synthetische Daten und Dokumente verwenden. Der Zugang erfordert eine Sitzung mit eingerichtetem zweiten Faktor. Vor dem Einsatz mit echten Mieterdaten Zugriffsschutz, HTTPS, Zugangsdaten und Upload-Prüfung prüfen und die Wiederherstellung aus einem Backup in der vorgesehenen Umgebung testen. [Sicherheit](docs/SECURITY.md) · [Deployment](docs/DEPLOYMENT.md) · [Backup und Wiederherstellung](docs/BACKUP_RESTORE.md) · [Abnahme-Checkliste](docs/RELEASE_CHECKLIST.md) · [Release Notes](CHANGELOG.md)

Das Repository enthält keine Projektlizenz.

## Immobilienbewertung

Unter „Wertentwicklung“ lassen sich Immobilien bewerten, Investitionen prüfen und Berichte erstellen. Das Dashboard zeigt Abdeckung und Kennzahlen des Bestands. Die optionale KI ist standardmäßig deaktiviert. [Datenquellen, Berechnungen, Einrichtung und Grenzen](docs/VALUATION.md).
