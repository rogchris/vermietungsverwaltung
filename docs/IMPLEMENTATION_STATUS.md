# Projektstand

Die Anwendung unterstützt Immobilien und Mietverträge, Mietforderungen und Zahlungen mit manuell bestätigtem CSV-Bankabgleich, ein Reparaturarchiv je Einheit, private Dokumente und PDF-Berichte, die jährliche Nebenkostenabrechnung mit Prüfansicht (Heizkosten laut Messdienst, ohne Verbrauchsabrechnung aus Zählerständen), Ankauf und Bankmappen. Die Test-Suite deckt Fachlogik, PostgreSQL und Browserabläufe mit synthetischen Daten ab.

Die Betriebsdokumentation beschreibt die Einrichtung einer eigenen Instanz. Version 1.0.0 ist vorbereitet. Vor echtem Betrieb und vor dem Release-Tag die [Abnahme auf dem Zielserver](RELEASE_CHECKLIST.md) durchführen. [Release Notes](../CHANGELOG.md)

[Tests](TESTING.md) · [Deployment](DEPLOYMENT.md) · [Sicherheit](SECURITY.md)

## Roadmap

Stand 13. Dezember 2026. Die verlinkten GitHub-Meilensteine zeigen den laufenden Fortschritt.

| Milestone | Open issues |
| --- | --- |
| [Production Release](https://github.com/rogchris/vermietungsverwaltung/milestone/1) | [#10 Prepare the first production release](https://github.com/rogchris/vermietungsverwaltung/issues/10) |
| [Core Property Management](https://github.com/rogchris/vermietungsverwaltung/milestone/2) | [#11 Manage security deposits by tenancy](https://github.com/rogchris/vermietungsverwaltung/issues/11), [#12 Add a deadline calendar and payment reminders](https://github.com/rogchris/vermietungsverwaltung/issues/12) |
| [Financial Management](https://github.com/rogchris/vermietungsverwaltung/milestone/3) | [#13 Expand property financial reporting and tax exports](https://github.com/rogchris/vermietungsverwaltung/issues/13) |
| [Tenancies and Maintenance](https://github.com/rogchris/vermietungsverwaltung/milestone/4) | [#14 Document handovers, meter readings and rent adjustments](https://github.com/rogchris/vermietungsverwaltung/issues/14), [#15 Add supporting documents and correction previews to service charge statements](https://github.com/rogchris/vermietungsverwaltung/issues/15), [#17 Plan maintenance and manage service providers](https://github.com/rogchris/vermietungsverwaltung/issues/17) |
| [Automation](https://github.com/rogchris/vermietungsverwaltung/milestone/5) | [#16 Automate bank reconciliation and document workflows](https://github.com/rogchris/vermietungsverwaltung/issues/16) |
| [Tenant Portal and Usability](https://github.com/rogchris/vermietungsverwaltung/milestone/6) | [#18 Plan a tenant portal and usability improvements](https://github.com/rogchris/vermietungsverwaltung/issues/18) |
