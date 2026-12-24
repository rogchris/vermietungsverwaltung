# Abnahme auf dem Zielserver

Diese Liste gehört zu [Issue 10](https://github.com/rogchris/vermietungsverwaltung/issues/10) und wird vor der ersten Nutzung mit echten Mieterdaten abgearbeitet. Bis zum letzten Abschnitt nur synthetische Daten verwenden. `dc` steht für `docker compose --env-file .env.production -f compose.production.yaml`.

Lokal wurden Compose-Start, Migrationen, MFA, Upload, PDF-Erzeugung, Passwort-Reset, Backup und Restore am 23. Dezember 2026 mit synthetischen Daten und einem lokalen Zertifikat geprüft. Das ersetzt die folgenden Prüfungen nicht.

## 1. Server und Start

- [ ] SSH nur mit Schlüssel, Firewall lässt eingehend nur TCP 80 und 443, UDP 443 und den eingeschränkten SSH-Zugang zu.
- [ ] DNS der Domain zeigt auf den Server, bei IPv6 auch der AAAA-Record.
- [ ] `.env.production` ausgefüllt, Dateimodus 0600, alle Geheimnisse unabhängig und zufällig. Vorgehen: [Deployment](DEPLOYMENT.md#vorbereiten).
- [ ] `dc config --quiet`, `dc build` und `dc up -d` laufen ohne Fehler. `dc ps -a` zeigt App, Worker, PostgreSQL und ClamAV als gesund und den Migrationsdienst mit Exit 0.

## 2. HTTPS und Anmeldung

- [ ] `https://DOMAIN/api/health` antwortet mit `{"status":"ok"}` und einem gültigen öffentlichen Zertifikat. HTTP leitet auf HTTPS um.
- [ ] Administratorkonto angelegt, MFA eingerichtet, Wiederherstellungscodes getrennt vom Server verwahrt.
- [ ] Abmelden und erneut mit Passwort und zweitem Faktor anmelden.
- [ ] Passwort-Reset einmal ausgeführt. Das alte Passwort wird danach abgewiesen.

## 3. Uploads, Virenprüfung und Berichte

- [ ] `dc logs clamav` zeigt aktuelle Signaturen und keine Downloadfehler.
- [ ] Der [EICAR-Testtext](https://www.eicar.org/download-anti-malware-testfile/) wird über `dc exec -T clamav clamdscan -` erkannt. Er wird direkt an den Scanner übergeben, weil die App nur PDF, JPEG und PNG annimmt.
- [ ] Ein synthetisches PDF lässt sich hochladen und wieder herunterladen.
- [ ] Nach `dc stop clamav` wird ein Upload abgelehnt. Danach `dc start clamav` ausführen.
- [ ] Ein Bericht wird als PDF erzeugt und lässt sich öffnen.
- [ ] Chromium-Sandbox entschieden: mit `CHROMIUM_SANDBOX=1` erfolgreich gestartet oder das [Restrisiko](SECURITY.md#pdf-worker-und-chromium-sandbox) ausdrücklich akzeptiert. Ohne angepasstes Seccomp-Profil startete die Sandbox im lokalen Test nicht.

## 4. Backup und Restore

- [ ] `restic version` zeigt mindestens 0.17. Das externe Ziel ist eingerichtet.
- [ ] Kopien des Restic-Schlüssels und von `BETTER_AUTH_SECRET` sind zusätzlich außerhalb von Server und Backupziel sicher hinterlegt.
- [ ] Erster manueller Lauf von `backup.sh` und `verify.sh` erfolgreich, Timer aktiviert und ein automatischer Lauf geprüft.
- [ ] Restore vom externen Ziel in ein getrenntes Projekt durchgeführt, Dateiprüfung endet mit Exit 0, Salden stichprobenartig verglichen. Vorgehen: [Backup und Restore](BACKUP_RESTORE.md#wiederherstellen).
- [ ] Dauer des Restores notiert.

## 5. Betrieb

- [ ] `infra/monitor.sh` läuft regelmäßig. Ein absichtlich ausgelöster Fehler und ein ausbleibendes Backup lösen einen Alarm aus.
- [ ] Aufbewahrungsfristen für Dokumente, Berichte und Backups festgelegt.
- [ ] Zuständige Person für Updates, Backups und Störungen benannt.
- [ ] Update nach [Anleitung](DEPLOYMENT.md#betrieb-und-updates) einmal mit synthetischen Daten geprobt.

## 6. Freigabe

- [ ] Synthetische Daten und Testzugänge entfernt, am einfachsten durch eine frische Installation mit neuen Geheimnissen.
- [ ] Datum in den [Release Notes](../CHANGELOG.md) eingetragen und CI auf `main` grün.
- [ ] Tag `v1.0.0` und GitHub-Release erstellt, Issue 10 geschlossen.
