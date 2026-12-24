# Release Notes

## 1.0.0 (in Vorbereitung)

Erste Version für den produktiven Betrieb einer eigenen Instanz. Der Tag folgt nach der [Abnahme auf dem Zielserver](docs/RELEASE_CHECKLIST.md).

### Funktionen

- **Bestand und Verträge:** Immobilien, Einheiten, Mieter und Mietverträge mit historischen Mietkonditionen, dazu ein Reparaturarchiv je Einheit.
- **Finanzen:** Monatsforderungen aus den gültigen Konditionen, Teilzahlungen, Ausgaben, Stornos und Rückstände. Zahlungseingänge lassen sich per CSV mit offenen Forderungen abgleichen. [Finanzregeln](docs/FINANCE.md)
- **Nebenkostenabrechnung:** Verteilerschlüssel je Objekt, Heizkosten laut Messdienst, Prüfansicht mit Vorjahresvergleich, Festschreiben mit Buchung und PDF je Mietverhältnis.
- **Dokumente und Berichte:** privater Dateispeicher mit Virenprüfung, PDF-Berichte über einen eigenen Worker und ein vollständiger Datenexport für Administratoren.
- **Ankauf:** Szenarien mit Finanzierung und eine [Bankmappe](docs/BANK_PACKAGE.md).
- **Zugang:** Anmeldung mit verpflichtendem zweitem Faktor, Rollen für Administratoren und Betrachter, Auditprotokoll. [Sicherheit](docs/SECURITY.md)

### Zuletzt behoben

- Guthaben aus der Nebenkostenabrechnung zählen im Zahlungsbericht nicht mehr als Zahlungseingang. Nachzahlungen sind im Mietbericht gekennzeichnet.
- Seiten werden mit einer Content-Security-Policy ausgeliefert, und die CI prüft Abhängigkeiten auf bekannte Schwachstellen.
- Ein vergessenes Passwort lässt sich [auf dem Server zurücksetzen](docs/DEPLOYMENT.md#passwort-vergessen).
- Die Dateiprüfung nach einem Restore läuft im Worker-Image.
- Der Datenexport enthält auch die Nebenkostenabrechnung mit Verteilerschlüsseln, Personenzahlen, Heizkosten und festgeschriebenen Fassungen.

### Voraussetzungen

- Ubuntu 24.04 LTS mit Docker Engine und Compose sowie eine eigene Domain.
- Restic ab Version 0.17. Das Paket aus Ubuntu 24.04 ist zu alt.

### Bekannte Grenzen

- Es gibt nur das bei der Einrichtung angelegte Administratorkonto. Weitere Konten lassen sich noch nicht über die Anwendung oder einen Befehl anlegen.
- Wer den zweiten Faktor und alle Wiederherstellungscodes verliert, kann den Zugang nicht mit einem mitgelieferten Befehl wiederherstellen.
- Alle Konten arbeiten in einem gemeinsamen Bestand ohne Mandantentrennung.
- Chromium läuft im Worker standardmäßig ohne Sandbox. [Restrisiko](docs/SECURITY.md#pdf-worker-und-chromium-sandbox)
- Verbrauchsabrechnung aus Zählerständen, Kautionen, Fristenkalender und Mahnungen sind nicht enthalten. Das PDF der Nebenkostenabrechnung ist eine Berechnungshilfe und vor dem Versand zu prüfen.
