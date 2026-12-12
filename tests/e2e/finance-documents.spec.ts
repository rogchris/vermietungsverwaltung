import { PDFDocument } from "pdf-lib";
import { renderBankPackageV1 } from "../../src/modules/bank-package/content";
import { bankPayload } from "../../src/modules/bank-package/service";
import { bankFixture } from "../support/bank-fixture";
import { expect, test, type Page } from "@playwright/test";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { storeDocument } from "../../src/modules/documents/service";
import { getDb } from "../../src/lib/db";
import { berlinToday } from "../../src/modules/stammdaten/calendar";
import { generateReceivables, recordExpense, recordPayment } from "../../src/modules/finance/service";
import { expenseInput, paymentInput } from "../../src/modules/finance/validation";
import { processNextReport } from "../../src/modules/reports/jobs";
import { renderPdf } from "../../src/modules/reports/pdf";
import { masterDataFixture } from "../support/master-data-fixture";
import { financeFixture } from "../support/finance-fixture";

const db = getDb();
test.beforeEach(async () => {
  // Die Ansichtsgrößen teilen sich den lokalen Test-Limiter.
  await db.rateLimit.deleteMany({
    where: { OR: [{ key: { startsWith: "127.0.0.1|" } }, { key: { startsWith: "no-trusted-ip|" } }] },
  });
});
test.afterAll(() => db.$disconnect());

async function authenticate(page: Page, user: Awaited<ReturnType<typeof masterDataFixture>>, beforeMfa?: () => Promise<void>) {
    await page.goto("/anmelden");
    await page.getByLabel("E-Mail-Adresse").fill(user.email);
    await page.getByLabel("Passwort", { exact: true }).fill(user.password);
    await page.getByRole("button", { name: "Anmelden", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Zwei-Faktor-Schutz einrichten" })).toBeVisible();
    await beforeMfa?.();
    await page.getByLabel("Passwort", { exact: true }).fill(user.password);
    await page.getByRole("button", { name: "Schlüssel erstellen" }).click();
    const secret = await page.getByTestId("totp-secret").innerText();
    await page.getByRole("checkbox").check();
    await page.getByLabel("Code aus der Authenticator-App").fill(await createOTP(base32.decode(secret)).totp());
    await page.getByRole("button", { name: "MFA aktivieren" }).click();
    await expect(page.getByRole("heading", { name: "Arbeitsbereich" })).toBeVisible();
}

test("bucht Teilzahlungen, lädt Belege hoch und lädt einen erzeugten PDF-Bericht herunter", async ({ page, request }) => {
  test.setTimeout(90_000);
  const user = await masterDataFixture(true);
  try {
    const { propertyId, leaseId } = await financeFixture(user.id, user.prefix, "2000-01-01");
    const month = berlinToday().toISOString().slice(0, 7);
    await authenticate(page, user);

    await page.goto("/finanzen?monat=" + month + "&objekt=" + propertyId);
    await page.getByRole("button", { name: "Mietforderungen erzeugen" }).click();
    await expect(page.getByRole("status")).toHaveText("1 neue Mietforderungen erzeugt.");
    await page.getByText("Zahlung erfassen", { exact: true }).click();
    await page.locator("details[open]").filter({ hasText: "Zahlung erfassen" }).getByLabel("Betrag (EUR)").fill("600");
    await page.getByRole("button", { name: "Zahlung speichern" }).click();
    await expect(page.getByRole("status")).toHaveText("Änderung gespeichert.");
    const tabs = page.getByRole("navigation", { name: "Finanzbereiche" });
    await expect(tabs.getByRole("link", { name: "Zahlungen (1)" })).toHaveAttribute("aria-current", "page");
    await page.getByText("Zahlung bearbeiten", { exact: true }).click();
    await page.getByRole("button", { name: "Betrag zuordnen" }).locator("..").locator("..").getByLabel("Betrag (EUR)").fill("600");
    await page.getByRole("button", { name: "Betrag zuordnen" }).click();
    // Vollständig zugeordnet: Das Zuordnungsformular entfällt nach der Weiterleitung.
    await expect(page.getByRole("button", { name: "Betrag zuordnen" })).toHaveCount(0);
    await tabs.getByRole("link", { name: "Forderungen (1)" }).click();
    await expect(tabs.getByRole("link", { name: "Forderungen (1)" })).toHaveAttribute("aria-current", "page");
    await expect(page.locator("section").filter({ has: page.getByRole("heading", { name: "Mietforderungen", exact: true }) }).getByText("300,00 €", { exact: true })).toBeVisible();
    await expect(page.locator("section").filter({ has: page.getByRole("heading", { name: "Mietforderungen", exact: true }) })
      .getByText(/^Teilbezahlt/)).toBeVisible();

    await page.goto("/immobilien/" + crypto.randomUUID());
    await expect(page.getByRole("heading", { name: "Seite nicht gefunden" })).toBeFocused();
    await expect(page.getByRole("navigation", { name: "Stammdaten" })).toBeVisible();
    await page.getByRole("link", { name: "Zum Dashboard" }).click();
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

    const due = await db.rentReceivable.findFirstOrThrow({ where: { leaseId, period: new Date(month + "-01") } });
    await recordPayment(user.id, paymentInput.parse({
      id: crypto.randomUUID(), propertyId, receivedOn: "2000-01-03", amount: "150", note: "Synthetische Altzahlung",
      allocations: [{ receivableId: due.id, amount: "100" }],
    }));
    await page.goto("/finanzen?monat=2000-01&objekt=" + propertyId + "&ansicht=zahlungen");
    await expect(page.getByRole("heading", { name: "Berichtszeitraum 01.01.2000 – 31.01.2000" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Stichtag 31.01.2000" })).toBeVisible();
    const payments = page.locator("section").filter({ has: page.getByRole("heading", { name: "Zahlungen", exact: true }) });
    await expect(payments.getByText("Guthaben und Zuordnungen zeigen den aktuellen Buchungsstand.", { exact: false })).toBeVisible();
    await expect(payments.getByText("Aktuell nicht zugeordnet", { exact: true })).toBeVisible();
    await expect(payments.getByText("50,00 €", { exact: true })).toBeVisible();

    await page.goto("/dokumente?objekt=" + propertyId);
    const malformed = await page.request.post("/api/dokumente", {
      headers: { origin: new URL(page.url()).origin, "content-type": "multipart/form-data; boundary=test" },
      data: "unvollständige Testanfrage",
    });
    expect(malformed.status()).toBe(400);
    expect(await malformed.json()).toEqual({ error: "INVALID_UPLOAD" });
    const oversized = await page.request.post("/api/dokumente", {
      headers: { origin: new URL(page.url()).origin },
      multipart: { propertyId, file: { name: "zu-gross.png", mimeType: "image/png", buffer: Buffer.alloc(11 * 1024 * 1024) } },
    });
    expect(oversized.status()).toBe(413);
    const input = page.getByLabel("Datei");
    await input.setInputFiles({ name: "ungültig.png", mimeType: "image/png", buffer: Buffer.from("synthetisch aber ungültig") });
    await page.getByRole("button", { name: "Dokument hochladen" }).click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("PDF, JPEG oder PNG");
    const guide = await PDFDocument.create();
    guide.addPage().drawText("Demo-Beleg A01 - fiktiv");
    await input.setInputFiles({ name: "demo-beleg-a01.pdf", mimeType: "application/pdf", buffer: Buffer.from(await guide.save()) });
    await page.getByRole("button", { name: "Dokument hochladen" }).click();
    const link = page.getByRole("link", { name: "demo-beleg-a01.pdf" });
    await expect(link).toBeVisible();
    const href = (await link.getAttribute("href"))!;
    expect((await request.get(href)).status()).toBe(401);
    expect((await page.request.get(href)).headers()["cache-control"]).toContain("no-store");
    await db.user.update({ where: { id: user.id }, data: { role: "VIEWER" } });
    expect((await page.request.post("/api/dokumente", { multipart: { propertyId } })).status()).toBe(403);
    expect((await page.request.get("/api/verwaltung/export")).status()).toBe(403);
    await db.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });

    await page.goto("/berichte?monat=" + month + "&objekt=" + propertyId);
    await page.getByLabel("Berichtstyp").selectOption("CASHFLOW");
    await page.getByRole("button", { name: "PDF erstellen" }).click();
    await expect(page.getByText("Bericht beauftragt.")).toBeVisible();
    expect(await processNextReport(renderPdf)).toBe(true);
    const download = page.getByRole("link", { name: "PDF herunterladen" });
    await expect(download).toBeVisible({ timeout: 15_000 });
    const pdf = await page.request.get((await download.getAttribute("href"))!);
    expect(pdf.status()).toBe(200);
    expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
    const archive = await page.request.get("/api/verwaltung/export");
    expect(archive.status()).toBe(200);
    expect(archive.headers()["cache-control"]).toContain("no-store");
    const bytes = await archive.body();
    expect(bytes.subarray(0, 10).toString()).toBe("daten.json");
    expect(bytes.includes(Buffer.from("demo-beleg-a01.pdf"))).toBe(true);
    expect(bytes.includes(Buffer.from(user.password))).toBe(false);
    // Eine Forderung aus 2000 ist unabhängig vom Ausführungstag überfällig.
    await generateReceivables(user.id, new Date("2000-01-01"), propertyId);
    await page.goto("/dashboard?monat=" + month + "&objekt=" + propertyId);
    await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();
    const todo = page.locator("section").filter({ has: page.getByRole("heading", { name: "Was ist zu tun?" }) });
    await expect(todo.getByRole("heading", { name: /^Überfällige Mieten \(\d+\)$/ })).toBeVisible();
    const oldest = todo.getByRole("link", { name: new RegExp("^" + user.prefix + " · Testeinheit") }).first();
    await expect(oldest).toContainText("Miete 2000-01");
    await expect(oldest).toHaveAttribute("href", "/mietvertraege/" + leaseId);
    await expect(page.getByRole("definition").filter({ hasText: /^zum \d{2}\.\d{2}\.\d{4} · offen gesamt/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  } finally { await user.dispose(); }
});

test("legt ein Kaufobjekt an, speichert Kalkulation und Darlehen und übernimmt den Bestand", async ({ page }) => {
  test.setTimeout(80_000);
  const user = await masterDataFixture(true);
  try {
    await authenticate(page, user);
    await page.goto("/ankauf?neu=1");
    await page.getByLabel("Objektbezeichnung").fill(user.prefix);
    await page.getByLabel("Straße").fill("Testweg");
    await page.getByLabel("Hausnummer").fill("1");
    await page.getByLabel("Postleitzahl").fill("00000");
    await page.getByRole("textbox", { name: /^Ort/ }).fill("Testort");
    await page.getByLabel("Bundesland").selectOption("HE");
    await page.getByLabel("Wohnfläche (m²)").fill("90");
    await page.getByLabel("Kaufpreis (EUR)").fill("100000");
    await page.getByLabel("Erwartete Jahresnettokaltmiete (EUR)").fill("12000");
    await page.getByRole("button", { name: "Speichern", exact: true }).click();
    await expect(page.getByRole("heading", { name: user.prefix })).toBeVisible();
    await page.getByLabel("Grunderwerbsteuer (%)").fill("6");
    await page.getByLabel("Notar (%)").fill("1,5");
    await page.getByLabel("Grundbuch (%)").fill("0,5");
    await page.getByLabel("Makler (%)").fill("0");
    await page.getByLabel("Eigenkapital (EUR)").fill("40000");
    await page.getByRole("button", { name: "Szenario speichern" }).click();
    await expect(page.getByText("Kapitalbedarf 108.000,00 €", { exact: true })).toBeVisible();
    await page.getByText("Darlehen oder Anschlussfinanzierung hinzufügen", { exact: true }).click();
    await page.getByLabel("Darlehensname").fill("Synthetisches Darlehen");
    await page.getByLabel("Darlehensbetrag (EUR)").fill("68000");
    await page.getByLabel("Sollzinssatz (%)").fill("3");
    await page.getByLabel("Anfangstilgung (%)").fill("2");
    await page.getByRole("button", { name: "Darlehen hinzufügen" }).click();
    await expect(page.getByRole("heading", { name: "Synthetisches Darlehen" })).toBeVisible();
    await expect(page.getByText("Finanzierungslücke 0,00 €", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Als Bestandsimmobilie übernehmen" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Als Bestandsimmobilie übernehmen" }).click();
    await expect(page.getByRole("status")).toHaveText("Kaufobjekt in den Bestand übernommen.");
    await page.getByRole("link", { name: "Kaufarchiv öffnen" }).click();
    await expect(page.getByText("Übernommenes Kaufprojekt · archiviert")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Synthetisches Darlehen" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  } finally { await user.dispose(); }
});

test("erstellt eine Bankmappe mit Nachweis und lädt die unveränderte Fassung herunter", async ({ page, request, browser }) => {
    test.setTimeout(90_000);
  const user = await masterDataFixture(true);
  try {
    const fixture = await bankFixture(user.id, user.prefix);
    await authenticate(page, user);
    await page.goto("/ankauf/" + fixture.id);
    await page.getByRole("link", { name: "Bankmappe öffnen" }).click();
    await page.getByLabel("Exposé / Objektunterlagen").selectOption(fixture.documentId);
    await page.getByRole("checkbox", { name: "test-expose.pdf" }).check();
    await page.getByLabel("Mietpositionen").fill("EG | vermietet | 800,25 | Angabe");
    await page.getByLabel("Eigene Risikohinweise").fill("Synthetischer Prüfhinweis");
    await page.getByRole("button", { name: "Bankmappe erstellen" }).click();
    await expect(page.getByRole("heading", { name: "Bankmappe · Version 1" })).toBeVisible();
    await expect(page.getByRole("listitem").filter({ hasText: /^Eigenkapitalnachweis · Fehlt$/ })).toBeVisible();
    const jobId = new URL(page.url()).searchParams.get("version")!;
    const snapshot = await db.bankSnapshot.findUniqueOrThrow({ where: { jobId } });
    expect(renderBankPackageV1(bankPayload(snapshot), snapshot.version)).toContain("Eigenkapitalrendite");
    expect(await processNextReport(renderPdf)).toBe(true);
    expect((await db.reportJob.findUniqueOrThrow({ where: { id: jobId } })).status).toBe("READY");
    const link = page.getByRole("link", { name: "Bankmappe herunterladen" });
    await expect(link).toBeVisible({ timeout: 15_000 });
    const href = (await link.getAttribute("href"))!;
    const original = await page.request.get(href);
    expect(original.status()).toBe(200);
    expect((await request.get(href)).status()).toBe(401);
    expect(original.headers()["cache-control"]).toContain("no-store");
    expect(original.headers()["content-disposition"]).toContain("bankmappe-v1.pdf");
    const printable = await page.request.get(href + "?druck=1");
    expect(printable.headers()["content-disposition"]).toContain("inline");
    const pdf = await original.body();
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    const fileLink = page.getByRole("link", { name: "A01 · test-expose.pdf" });
    const fileUrl = (await fileLink.getAttribute("href"))!;
    expect((await request.get(fileUrl)).status()).toBe(401);
    expect(await (await page.request.get(fileUrl)).body()).toEqual(fixture.bytes);
    const sharedDocumentUrl = "/api/dokumente/" + fixture.documentId;
    const exportUrl = "/api/verwaltung/export";
    for (const path of [sharedDocumentUrl, exportUrl]) {
      expect((await request.get(path)).status()).toBe(401);
    }

    const viewer = await masterDataFixture(true);
    const viewerPage = await browser.newPage({ baseURL: new URL(page.url()).origin });
    try {
      await db.user.update({ where: { id: viewer.id }, data: { role: "VIEWER" } });
      await authenticate(viewerPage, viewer, async () => {
        for (const path of [sharedDocumentUrl, href, fileUrl, exportUrl]) {
          expect((await viewerPage.request.get(path)).status()).toBe(403);
        }
        expect((await viewerPage.request.post("/api/dokumente")).status()).toBe(403);
      });
      const sharedDocument = await viewerPage.request.get(sharedDocumentUrl);
      expect(sharedDocument.status()).toBe(200);
      expect(await sharedDocument.body()).toEqual(fixture.bytes);
      for (const path of [href, fileUrl]) {
        const foreign = await viewerPage.request.get(path);
        expect(foreign.status()).toBe(404);
        expect(await foreign.json()).toEqual({ error: "NOT_FOUND" });
      }
      expect((await viewerPage.request.get(exportUrl)).status()).toBe(403);
    } finally {
      await viewerPage.close();
      await viewer.dispose();
    }
    const combined = await PDFDocument.load(pdf);
    expect(combined.getPageCount()).toBeGreaterThan(12);
    expect((await page.request.get(fileUrl.replace(fixture.documentId, crypto.randomUUID()))).status()).toBe(404);
    await db.acquisitionProject.update({ where: { id: fixture.id }, data: { name: "Nachträglich geändert" } });
    expect(await (await page.request.get(href)).body()).toEqual(pdf);
    await page.getByRole("link", { name: /^Version 1/ }).click();
    await expect(page.getByText("Projektstand im Snapshot: " + user.prefix + ".")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
  } finally { await user.dispose(); }
});

test("gleicht eine CSV für mehrere Immobilien ab und blockiert den Wiederimport", async ({ page }) => {
  test.setTimeout(60_000);
  const user = await masterDataFixture(true);
  try {
    const first = await financeFixture(user.id, user.prefix + " Haus A", "2000-01-01");
    const second = await financeFixture(user.id, user.prefix + " Haus B", "2000-01-01");
    const today = berlinToday();
    const day = today.toISOString().slice(0, 10);
    await generateReceivables(user.id, today, first.propertyId);
    await generateReceivables(user.id, today, second.propertyId);
    const dues = await Promise.all([first, second].map(({ leaseId }) => db.rentReceivable.findFirstOrThrow({ where: { leaseId } })));
    await authenticate(page, user);

    const month = day.slice(0, 7);
    const paymentsUrl = "/finanzen?monat=" + month + "&ansicht=zahlungen";
    await page.goto(paymentsUrl);
    await page.getByText("Bankabgleich", { exact: true }).click();
    const file = {
      name: "synthetisch.csv", mimeType: "text/csv",
      buffer: Buffer.from([
        "Umsatz-ID;Buchungsdatum;Betrag;Währung;Verwendungszweck",
        `${crypto.randomUUID()};${day};600,00;EUR;Synthetische Miete A`,
        `${crypto.randomUUID()};${day};700,00;EUR;Synthetische Miete B`,
      ].join("\n")),
    };
    const upload = async (input = file) => {
      await page.getByLabel("Kontoauszug (CSV)").setInputFiles(input);
      await page.getByRole("button", { name: "Vorschau anzeigen" }).click();
    };
    const previewRow = (purpose: string) => page.getByRole("article")
      .filter({ hasText: purpose }).filter({ has: page.getByRole("button", { name: "Zahlung buchen" }) });

    await upload({ ...file, buffer: Buffer.from(file.buffer.toString().replace("600,00", "900,00")) });
    const ambiguous = previewRow("Synthetische Miete A");
    await expect(ambiguous.getByText("Mehrere Forderungen passen zum Betrag.", { exact: false })).toBeVisible();
    await expect(ambiguous.getByLabel("Offene Forderung")).toHaveValue("");
    await expect(ambiguous.getByRole("option", { name: user.prefix + " Haus B", exact: false })).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));

    await upload();
    await expect(previewRow("Synthetische Miete A").getByRole("heading")).toContainText("600,00 €");
    const properties = [first.propertyId, second.propertyId];
    expect(await db.payment.count({ where: { propertyId: { in: properties } } })).toBe(0);
    for (const [index, suffix] of ["A", "B"].entries()) {
      const row = previewRow("Synthetische Miete " + suffix);
      await row.getByLabel("Offene Forderung").selectOption(dues[index].id);
      await expect(row.getByLabel("Zuordnungsbetrag (EUR)")).toHaveValue(index === 0 ? "600,00" : "700,00");
      await row.getByRole("button", { name: "Zahlung buchen" }).click();
      await expect(page.getByText("Zahlung gebucht.", { exact: true })).toHaveCount(index + 1);
    }
    const payments = await db.payment.findMany({ where: { propertyId: { in: properties } }, orderBy: { amount: "asc" } });
    expect(payments.map(({ propertyId }) => propertyId)).toEqual(properties);

    await upload();
    await expect(page.getByText("Bereits verarbeitet.", { exact: true })).toHaveCount(2);
    await expect(page.getByRole("button", { name: "Zahlung buchen" })).toHaveCount(0);

    await db.user.update({ where: { id: user.id }, data: { role: "VIEWER" } });
    await upload();
    await expect(page.getByRole("main").getByRole("alert")).toContainText("Administratorkonto");

    const tabs = page.getByRole("navigation", { name: "Finanzbereiche" });
    await tabs.getByRole("link", { name: /^Forderungen/ }).click();
    const table = page.getByRole("table", { name: "Mietforderungen im Zeitraum" });
    await expect(table.getByRole("row").filter({ hasText: user.prefix + " Haus A" }).getByText("300,00 €", { exact: true })).toBeVisible();
    await expect(table.getByRole("row").filter({ hasText: user.prefix + " Haus B" }).getByText("200,00 €", { exact: true })).toBeVisible();
    await page.goto(paymentsUrl);
    await expect(page.getByText("Bankabgleich", { exact: true })).toHaveCount(0);
  } finally { await user.dispose(); }
});

test("führt das Reparaturarchiv je Einheit mit Ausgaben und Belegen", async ({ page }) => {
  test.setTimeout(60_000);
  const user = await masterDataFixture(true);
  try {
    const { propertyId, unitId } = await financeFixture(user.id, user.prefix);
    const other = await financeFixture(user.id, user.prefix + " separat");
    const expense = { paidOn: "2025-12-05", amount: "85", category: "MAINTENANCE", vendor: "Synthetischer Betrieb" };
    const expenseId = crypto.randomUUID();
    await recordExpense(user.id, expenseInput.parse({ ...expense, propertyId, unitId, id: expenseId, description: "Rechnung Dichtung" }));
    await recordExpense(user.id, expenseInput.parse({ ...expense, propertyId: other.propertyId, unitId: other.unitId,
      id: crypto.randomUUID(), description: "Fremde Instandhaltung" }));
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const upload = new FormData();
    upload.set("propertyId", propertyId);
    upload.set("expenseId", expenseId);
    upload.set("type", "INVOICE");
    upload.set("description", "");
    upload.set("file", new File([Buffer.from(await pdf.save())], "dichtung.pdf", { type: "application/pdf" }));
    const documentId = await storeDocument(user.id, upload);

    await authenticate(page, user);
    const href = "/einheiten/" + unitId;
    await page.goto(href);
    const archive = page.locator("#reparaturarchiv");
    await expect(archive.getByText("Rechnung Dichtung", { exact: true })).toBeVisible();
    await expect(archive.getByText("Fremde Instandhaltung")).toHaveCount(0);
    await archive.getByText("Reparatur erfassen", { exact: true }).click();
    await archive.getByLabel("Ausgeführt am").fill("2025-12-03");
    await archive.getByLabel("Beschreibung der Reparatur").fill("Dichtung getauscht");
    await archive.getByLabel("Verknüpfte Instandhaltungsausgabe").selectOption(expenseId);
    await archive.getByRole("button", { name: "Reparatur speichern" }).click();

    await expect(archive.getByRole("paragraph").filter({ hasText: /^Dichtung getauscht$/ })).toBeVisible();
    await expect(archive.getByText("Ausgeführt am 03.12.2025")).toBeVisible();
    await expect(archive.getByRole("link", { name: "dichtung.pdf" })).toHaveAttribute("href", "/api/dokumente/" + documentId);
    await expect(archive.getByRole("heading", { name: "Weitere Instandhaltungsausgaben" })).toHaveCount(0);
    await archive.getByText("Reparatur bearbeiten", { exact: true }).click();
    const edit = archive.locator("article");
    await edit.getByLabel("Beschreibung der Reparatur").fill("Dichtung und Ventil getauscht");
    await edit.getByRole("button", { name: "Änderungen speichern" }).click();
    await expect(archive.getByRole("paragraph").filter({ hasText: /^Dichtung und Ventil getauscht$/ })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));

    await db.user.update({ where: { id: user.id }, data: { role: "VIEWER" } });
    await page.goto(href);
    await expect(archive.getByRole("paragraph").filter({ hasText: /^Dichtung und Ventil getauscht$/ })).toBeVisible();
    await expect(archive.getByText("Reparatur erfassen", { exact: true })).toHaveCount(0);
  } finally { await user.dispose(); }
});
