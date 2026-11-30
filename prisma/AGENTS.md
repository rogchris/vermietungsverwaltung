# Prisma und Migrationen

- [Schema](schema.prisma) und [Migrationen](migrations/) gemeinsam prüfen. Neue Migrationen auf einer Entwicklungsdatenbank erstellen und bereits angewandte Migrationen unverändert lassen. Vorgehen und Datentypen beschreibt die [Datenbankdokumentation](../docs/DATABASE.md).
- SQL-Schutzregeln auch bei Änderungen am Prisma-Modell erhalten. Dazu zählen der Ausschluss überlappender Verträge, der partielle eindeutige Index für aktive Forderungsrevisionen und der Schutz von Bankmappen-Snapshots durch Trigger und Rollenrechte.
- Datenänderungen transaktional ausführen und Fremdschlüssel erhalten. Bei Schemaänderungen Bestandsschutz, Vorwärtskompatibilität, Datenübernahme und Rückfallstrategie prüfen. Datenbank-Constraints auf dem Server durchsetzen.
- Datenbankbefehle nur gegen das bestätigte Ziel ausführen. Für Schemaänderungen eingecheckte Migrationen anstelle von `prisma db push` verwenden. Produktive Datenbank-Resets unterlassen.
