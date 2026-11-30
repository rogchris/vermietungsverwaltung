# Hintergrundverarbeitung

- Bei Änderungen an [reports.ts](reports.ts) auch die [Berichtsverarbeitung](../src/modules/reports/jobs.ts) prüfen. Aufträge atomar übernehmen und Abschluss oder Wiederholung an den noch gültigen Versuch binden. Artefakte versuchsbezogen im privaten Dateispeicher ablegen.
- Das Chromium-Rendering ohne JavaScript, Service Worker und Netzanforderungen betreiben. Bei Bankmappen die eingefrorenen Daten und die geprüften Anlagen verwenden. Siehe [Betriebsdokumentation](../docs/DEPLOYMENT.md).
- Den Heartbeat für das Monitoring und den Forderungslauf für den aktuellen Monat einmal je Berliner Kalendertag erhalten.
- Zeit- und Ressourcenlimits sowie begrenzte Wiederholungen erhalten. Endgültige Fehler als solche festschreiben und vertrauliche Inhalte aus Worker-Protokollen fernhalten. Normalbetrieb, konkurrierende Übernahme, Fehler und Wiederholungen bei Änderungen prüfen.
