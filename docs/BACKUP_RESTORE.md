# Backup und Restore

`infra/backup/backup.sh` erstellt einen konsistenten PostgreSQL-Dump und ein Archiv der privaten Dateien. Dateien veröffentlichter Datensätze sind unveränderlich. Der Dump entsteht zuerst, damit ein danach erzeugtes Dateiarchiv die bereits referenzierten Inhalte enthält. Beide Teile werden mit SHA-256 versehen und mit Restic verschlüsselt übertragen.

## Einrichten

- Restic ab Version 0.17 installieren, weil die Sicherung `--stdin-from-command` benötigt. Das Paket aus Ubuntu 24.04 (0.16.4) ist zu alt. Eine aktuelle Version von den [Restic-Releases](https://github.com/restic/restic/releases) beziehen und die Prüfsumme kontrollieren. `backup.sh` bricht mit einer zu alten Version vor der Sicherung ab. Geprüft wurde mit 0.18.1. Einen eigenen externen Zielort und einen getrennt aufbewahrten Restic-Schlüssel einrichten. `RESTIC_REPOSITORY`, `RESTIC_PASSWORD_FILE` und `VERMIETUNG_PROJECT_DIR` in `/etc/vermietung/backup.env` hinterlegen. Passwortdatei und Umgebungsdatei mit Modus 0600 schützen. Bei SFTP den Hostschlüssel prüfen und im bekannten Hostspeicher hinterlegen.
- Das externe Repository nach Prüfung der Zieladresse einmalig mit `restic init` initialisieren. Den Dienst und Timer aus `infra/backup` nach `/etc/systemd/system` übernehmen, systemd neu laden und den Timer aktivieren. Er startet den Sicherungslauf viermal am Tag. Den ersten manuellen Lauf und die Sicherungskette prüfen.
- `bash infra/backup/verify.sh` prüft das Repository und listet Snapshots. Aufbewahrungsfristen und Löschung alter Snapshots nach fachlicher Freigabe festlegen. Automatisches Pruning ist nicht eingerichtet.

Das Anwendungsgeheimnis BETTER_AUTH_SECRET und der Restic-Schlüssel werden getrennt vom Repository sicher hinterlegt. Das Anwendungsgeheimnis wird für die Wiederherstellung verschlüsselter MFA-Daten benötigt.

## Wiederherstellen

1. Einen getrennten PostgreSQL-Container mit separatem Volume im Compose-Projekt `vermietung-restore` oder `vermietung-restore-NAME` starten. Eine konkrete Snapshot-ID auswählen. `VERMIETUNG_RESTORE_PROJECT=vermietung-restore bash infra/backup/restore.sh SNAPSHOT_ID vermietung_restore_NAME /absoluter/neuer/dateipfad` verwenden. Die Datenbank und das Verzeichnis müssen neu sein. Das Skript verlangt ein explizites Restore-Projekt, prüft die Archivprüfsummen und überschreibt kein bestehendes Ziel.
2. Die wiederhergestellte Datenbank und das Verzeichnis für eine isolierte Testinstanz konfigurieren. Mit `node --import tsx scripts/check-storage.ts` bei passender `DATABASE_URL` und passendem `APP_DATA_DIR` alle Dokumente gegen Größe und SHA-256 prüfen und fertige PDFs auf Dateiende, lesbare Struktur und mindestens eine Seite prüfen. Die PDF-Prüfung ist eine Strukturprüfung. Die Prüfsumme des Dateiarchivs sichert die Übereinstimmung mit der Sicherung. Der Befehl endet bei fehlenden oder beschädigten Dateien mit Status 1. Das Worker-Image enthält das Skript. Die wiederhergestellten Daten nur mit autorisierten Personen prüfen.
3. Healthcheck, Anmeldung, Dateiabruf, Salden und PDF-Erzeugung in der isolierten Instanz kontrollieren. Einen späteren Wechsel der laufenden App erst nach dokumentierter Abnahme und in einem Wartungsfenster durchführen.

## Lokaler Restore-Test

`node --import tsx scripts/backup-drill.ts` benötigt die migrierte, getrennte lokale Testdatenbank `vermietung_test`, isolierten Testdateispeicher und eine Datenbankrolle, die die temporäre Restore-Datenbank erstellen darf. Während des Drills dürfen keine anderen Tests oder Worker auf diese Testdatenbank zugreifen. PostgreSQL-Kommandozeilenwerkzeuge und `tar` müssen verfügbar sein. `PG_BIN_DIR` kann das Verzeichnis der PostgreSQL-Werkzeuge angeben. `RESTIC_DRILL_EXE` aktiviert zusätzlich einen Test mit lokalem Restic-Repository. Der Drill prüft Stammdaten und vergleicht ein synthetisches Dokument sowie ein PDF aus der Berichts-Queue bytegenau. Beim PDF prüft er zusätzlich die Lesbarkeit. Der Drill verwendet dafür einen synthetischen Renderer. Die Abnahme von Chromium, Anwendungsrolle, Wiederherstellungszeit und externem Backupziel erfolgt separat in der vorgesehenen Zielumgebung.
