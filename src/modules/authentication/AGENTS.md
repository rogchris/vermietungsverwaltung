# Authentifizierung

- Better Auth mit Prisma-Adapter und widerrufbaren Datenbanksitzungen verwenden. Passwort-Hashing, TOTP und Wiederherstellungscodes der Bibliothek überlassen. Die Ersteinrichtung erfolgt über den einmaligen Administratorbefehl.
- Geschützten Zugriff gemäß [policy.ts](policy.ts) an aktivierte MFA und eine faktorbestätigte Sitzung binden. Administratoraktionen zusätzlich auf die Administratorrolle beschränken.
- Die Freigabeliste der HTTP-Endpunkte, die Datenbank-Ratenbegrenzung und den Auditpfad für sicherheitsrelevante Ereignisse erhalten. Client-IP-Header nur von einem vertrauenswürdigen Proxy übernehmen. Details stehen in der [Sicherheitsdokumentation](../../../docs/SECURITY.md).
- Bestehende Passwortsitzungen nur nach neuer faktorbestätigter Anmeldung zum Arbeitsbereich zulassen. Wiederherstellungscodes vertraulich behandeln. Rollenentscheidungen serverseitig treffen und Änderungen an Anmeldung, MFA, Sitzungen und Rollen mit gezielten Negativtests absichern.
