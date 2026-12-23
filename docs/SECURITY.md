# Sicherheit

- Das erste Administratorkonto entsteht über einen einmaligen, transaktionalen Terminalbefehl mit verdeckter Passworteingabe. Better Auth erzeugt den Passwort-Hash. Die öffentliche Registrierung ist deaktiviert und die HTTP-Schnittstelle lässt nur die verwendeten Endpunkte zu.
- Der Arbeitsbereich verlangt eine gültige Datenbanksitzung, aktivierte MFA und eine Sitzung, die nach Faktorbestätigung erstellt wurde. Bereits bestehende Passwortsitzungen erhalten bei Aktivierung des zweiten Faktors keinen Zugriff.
- Better Auth prüft die Herkunft von Authentifizierungsanfragen. Authentifizierungsantworten erhalten `Cache-Control: private, no-store`. Bei HTTPS setzt Better Auth sichere Cookies. Sitzungskopien im Cookie-Cache sind deaktiviert.
- Anmelde- und MFA-Anfragen werden in PostgreSQL begrenzt. Lokal teilen Clients einen Grenzwert. Für eine spätere Proxy-Konfiguration darf die Anwendung ausschließlich eine vom vertrauenswürdigen Proxy gesetzte Client-IP verwenden.
- Wiederherstellungscodes sind verschlüsselt gespeichert und einmalig nutzbar. Neue Codes ersetzen die bisherigen. Eine Änderung des Passworts über die Oberfläche widerruft andere Sitzungen und führt zur erneuten Anmeldung.
- Ein vergessenes Passwort lässt sich nur über einen interaktiven Terminalbefehl auf dem Server zurücksetzen. Der Befehl widerruft alle Sitzungen und offenen Faktorbestätigungen des Kontos. Der zweite Faktor bleibt bestehen. Eine Rücksetzung über die Weboberfläche gibt es nicht. [Ablauf](DEPLOYMENT.md#passwort-vergessen)
- Die Erstinstallation, Passwortrücksetzungen, erfolgreich erzeugte MFA-Sitzungen und Änderungen der Kontosicherheit werden im Auditprotokoll erfasst. Es speichert Ereignis und Benutzerreferenz ohne Passwörter, Tokens oder Dokumenteninhalte.
- Die Produktionskonfiguration trennt Anwendungs- und Migrationsrolle. ClamAV ist dort für Uploads vorgeschrieben. Monitoring und Backup sind in der Betriebsdokumentation beschrieben.

## Browser-Schutz

`src/proxy.ts` setzt für jede Seite eine Content-Security-Policy mit einer neuen Nonce pro Anfrage. Skripte laufen nur mit dieser Nonce (`'strict-dynamic'`), `eval` ist nur in der Entwicklung erlaubt. Plugins, Einbettung in fremde Seiten und `<base>` sind gesperrt, Formulare dürfen nur an die eigene Herkunft senden. Styles erlauben Inline-Attribute, weil Komponenten einzelne `style`-Attribute setzen. Damit Next.js die Nonce anwenden kann, rendert das Root-Layout jede Seite dynamisch. API-Routen sind vom Proxy ausgenommen. Dateidownloads setzen eine eigene, restriktive CSP. Zusätzlich setzt `next.config.ts` `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy` und `Permissions-Policy`.

## PDF-Worker und Chromium-Sandbox

Der Worker rendert Berichte und Bankmappen mit Chromium. In der Produktionskonfiguration ist der Chromium-Sandboxmodus standardmäßig aus (`CHROMIUM_SANDBOX=0`), weil der Container ohne Linux-Capabilities und mit `no-new-privileges` läuft und die Sandbox dort User-Namespaces und ein passendes Seccomp-Profil braucht. Der Worker meldet diesen Zustand beim Start im Protokoll.

Restrisiko: Eine Schwachstelle in Chromium, die über den gerenderten Inhalt ausgelöst wird, wirkt ohne Sandbox direkt im Worker-Prozess. Dieser hat Zugriff auf die Datenbank mit der Anwendungsrolle und auf den privaten Dateispeicher. Gemindert wird das durch: escapte Werte in allen HTML-Vorlagen, deaktiviertes JavaScript, Offline-Kontext mit abgebrochenen Requests, keinen externen Netzwerkzugang, schreibgeschütztes Dateisystem, Speicher- und Prozesslimits sowie gepinnte Playwright- und Chromium-Versionen. Vor einem Einsatz mit echten Mieterdaten entweder die Sandbox nach erfolgreicher Startprobe mit `CHROMIUM_SANDBOX=1` aktivieren (siehe [Deployment](DEPLOYMENT.md)) oder dieses Restrisiko ausdrücklich akzeptieren und Playwright-Updates zeitnah einspielen.

## Stammdatenzugriff

Vor jedem Rendern einer Stammdatenseite wird die Sitzung serverseitig geprüft. Jede Stammdatenmutation erfordert zusätzlich die Administratorrolle und prüft die Eingaben neu. Das Audit speichert bei einer Mutation nur Aktion, Akteur, Typ und Referenz. Beim späteren Einrichten von Zugriffslogs dürfen Suchparameter mit Kontaktangaben nicht mitgeschrieben werden.

## Berechtigungsmatrix

Administratoren und Betrachter arbeiten in einem gemeinsamen Bestand. Beide Rollen können dessen fachliche Daten und reguläre Dokumente lesen, darunter gegebenenfalls personenbezogene Daten. Objektfilter begrenzen die Anzeige. Eine objektbezogene Rechtevergabe oder Mandantentrennung gibt es nicht. Betrachterkonten sind daher für Personen bestimmt, die den gesamten gemeinsamen Bestand lesen dürfen.

| Aktion oder Ressource | Ohne Sitzung | Sitzung ohne Faktorfreigabe | Betrachter mit MFA | Administrator mit MFA |
| --- | --- | --- | --- | --- |
| Fachseiten und reguläre Dokumente des gemeinsamen Bestands lesen | Verweigert | Verweigert | Erlaubt | Erlaubt |
| Stammdaten, Finanzen und Kaufprojekte ändern oder Dokumente hochladen | Verweigert | Verweigert | Verweigert | Erlaubt |
| Nebenkostenabrechnung festschreiben, stornieren, Schlüssel, Personenzahl und Heizkosten erfassen, Guthaben auszahlen | Verweigert | Verweigert | Verweigert | Erlaubt |
| Bericht, Abrechnungs-PDF oder Bankmappe beauftragen | Verweigert | Verweigert | Erlaubt | Erlaubt |
| Fertiges PDF aus einem eigenen Berichts- oder Bankmappenauftrag abrufen | Verweigert | Verweigert | Erlaubt | Erlaubt |
| Originalanlage einer eigenen Bankmappe abrufen | Verweigert | Verweigert | Erlaubt | Erlaubt |
| PDF oder Originalanlage aus einem fremden Auftrag abrufen | Verweigert | Verweigert | Verweigert | Verweigert |
| Fachlichen TAR-Export abrufen | Verweigert | Verweigert | Verweigert | Erlaubt |

Die HTTP-Routen für Dokumente, Berichte, Bankanlagen und Export liefern ohne Sitzung 401 und bei einer Sitzung ohne erforderliche Freigabe 403. PDF- und Bankanlagenrouten behandeln fremde Aufträge wie unbekannte Ressourcen und liefern 404. Originalanlagen sind über den Auftragsschutz abrufbar. Ein Dokument, das zugleich zum gemeinsamen Bestand gehört, unterliegt beim regulären Dokumentabruf weiterhin der dortigen gemeinsamen Leseregel.

## Dokumente, Berichte und Aufbewahrung

Uploads begrenzen die Anfragegröße und prüfen Dateisignatur, Dateityp, Berechtigung und Zuordnung. Dateien erhalten zufällige Speichernamen. Browserdownloads erfordern eine gültige Sitzung und unterbinden Zwischenspeicherung. PDF-Aufträge sind an ihr Konto gebunden. Der vollständige TAR-Export erfordert die Administratorrolle und enthält fachliche Daten, Dokumente, PDFs und Kontoprofile ohne Zugangsdaten. Die Zugangsdaten und Sitzungsgeheimnisse sind ausschließlich im entsprechend geschützten Betriebsbackup enthalten.

Vor einer Anonymisierung prüft der Betreiber fachliche Aufbewahrung, offene Vorgänge, Verträge und verbundene Dateien. Die App entfernt nach ausdrücklicher Bestätigung die Kontaktfelder eines archivierten Mieters. Historische Verträge und Finanzreferenzen bleiben erhalten. Dokumente, erzeugte PDFs und Backups werden gesondert nach der festgelegten Aufbewahrungsregel geprüft. Die App führt keine automatische Löschung dieser Unterlagen durch.

## Bankabgleich

Nur Administratoren mit bestätigter Anmeldung können eine CSV-Vorschau laden oder einen Bankumsatz bestätigen. Die CSV-Datei wird für die Vorschau eingelesen und nicht abgelegt. Bei Bestätigung speichert die Anwendung den Verwendungszweck im Zahlungseintrag und den Hash der Umsatz-ID zur Dublettenprüfung. CSV-Inhalte und Verwendungszwecke werden nicht protokolliert.
