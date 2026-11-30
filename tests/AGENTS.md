# Tests

- Reine Fachlogik in `unit` mit Vitest prüfen, PostgreSQL- und Worker-Verhalten in `integration` und Browserabläufe in `e2e` mit Playwright. Einrichtung und Befehle stehen in der [Testanleitung](../docs/TESTING.md).
- Die Schutzprüfung in [load-env.ts](support/load-env.ts) und die Prüfung des Datenbanknamens beim Anlegen temporärer Konten erhalten. Testartefakte im isolierten Dateispeicher halten und erzeugte Datensätze sowie Konten nach dem Test bereinigen.
- Integrationsdateien wegen der gemeinsamen Berichts-Queue seriell ausführen. Browsertests gegen den eigenen Produktionsbuild mit den drei konfigurierten Ansichtsgrößen ausführen.
- Integrations- und Browsertests mit eigenem Better-Auth-Testgeheimnis ausführen. Fixtures unter `support` wiederverwenden und weder produktive Datenbanken noch persönliche Konten einsetzen.
- Änderungen an Sicherheitsgrenzen mit Negativtests absichern. Bei Datumslogik Systemzeit kontrollieren und Monatsgrenzen, kurze Monate, Schaltjahre sowie gegebenenfalls Sommerzeit prüfen.
