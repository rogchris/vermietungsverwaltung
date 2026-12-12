import { expect, test, type Page } from "@playwright/test";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { getDb } from "../../src/lib/db";
import { expenseInput } from "../../src/modules/finance/validation";
import { generateReceivables, recordExpense } from "../../src/modules/finance/service";
import { processNextReport } from "../../src/modules/reports/jobs";
import { renderPdf } from "../../src/modules/reports/pdf";
import { masterDataFixture } from "../support/master-data-fixture";
import { financeFixture } from "../support/finance-fixture";

const db = getDb();
test.beforeEach(async () => {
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

test("erstellt eine Nebenkostenabrechnung, schreibt sie fest und lädt das PDF herunter", async ({ page }) => {
  test.setTimeout(90_000);
  const user = await masterDataFixture(true);
  try {
    const { propertyId } = await financeFixture(user.id, user.prefix, "2000-01-01");
    for (let month = 0; month < 12; month++) await generateReceivables(user.id, new Date(Date.UTC(2000, month, 1)), propertyId);
    const expense = { propertyId, unitId: "", category: "OPERATING", vendor: "" };
    await recordExpense(user.id, expenseInput.parse({ ...expense, id: crypto.randomUUID(), paidOn: "1999-06-01",
      amount: "1200", operatingCostType: "WATER", description: "Synthetische Vorjahresrechnung" }));
    await recordExpense(user.id, expenseInput.parse({ ...expense, id: crypto.randomUUID(), paidOn: "2000-06-02",
      amount: "100", operatingCostType: "HEATING", description: "Synthetische Heizkosten" }));
    await authenticate(page, user);

    await page.goto("/finanzen?monat=2000-06&objekt=" + propertyId);
    await page.locator("summary", { hasText: "Ausgabe erfassen" }).click();
    await page.getByLabel("Ausgabedatum").fill("2000-06-01");
    await page.getByLabel("Betrag (EUR)").last().fill("1500");
    await page.getByLabel("Kostenkategorie").selectOption("OPERATING");
    await page.getByLabel("Kostenart (nur Betriebskosten)").selectOption("WATER");
    await page.getByLabel("Beschreibung").fill("Synthetische Wasserrechnung");
    await page.getByRole("button", { name: "Ausgabe speichern" }).click();
    await expect(page.getByText("Änderung gespeichert.")).toBeVisible();

    await page.goto(`/abrechnung?objekt=${propertyId}&jahr=2000`);
    await expect(page.getByRole("heading", { name: "Nebenkostenabrechnung", level: 1 })).toBeVisible();
    await expect(page.getByLabel("Abrechnungsjahr")).toHaveValue("2000");
    const review = page.locator("section").filter({ has: page.getByRole("heading", { name: "Abrechnung prüfen" }) });
    const comparison = review.getByRole("table", { name: "Betriebskosten im Vorjahresvergleich" });
    await expect(comparison.getByRole("row").filter({ hasText: "Wasserversorgung" }).getByText("+300,00 €")).toBeVisible();
    await expect(review.getByRole("table", { name: "Betriebskosten ohne Beleg" }).getByText("Synthetische Wasserrechnung")).toBeVisible();
    await expect(review.getByText("Differenz (Ausgaben minus Messdienst)")).toBeVisible();
    await expect(review.locator("dd").filter({ hasText: "100,00 €" })).toHaveCount(2);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(await page.evaluate(() => innerWidth));
    const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Testeinheit · Test Person" }) });
    await expect(card.getByText("Nachzahlung")).toBeVisible();
    await expect(card.getByText("300,00 €")).toBeVisible();
    await page.getByRole("button", { name: "Abrechnung festschreiben" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Abrechnung festschreiben" }).click();
    await expect(page.getByText("Abrechnung festgeschrieben. Nachzahlungen und Guthaben sind gebucht.")).toBeVisible();
    await expect(page.getByText("Fassung 1 · festgeschrieben am")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Abrechnung prüfen" })).toHaveCount(0);

    await page.getByRole("button", { name: "PDF erstellen · Testeinheit" }).click();
    await expect(page.getByText("Bericht beauftragt.")).toBeVisible();
    expect(await processNextReport(renderPdf)).toBe(true);
    await page.reload();
    const download = page.getByRole("link", { name: "PDF herunterladen" });
    await expect(download).toBeVisible({ timeout: 15_000 });
    const response = await page.request.get((await download.getAttribute("href"))!);
    expect(response.headers()["content-type"]).toContain("application/pdf");

    await db.user.update({ where: { id: user.id }, data: { role: "VIEWER" } });
    await page.goto(`/abrechnung?objekt=${propertyId}&jahr=2000`);
    await expect(page.getByText("Fassung 1 · festgeschrieben am")).toBeVisible();
    await expect(page.getByText("Abrechnung stornieren")).toHaveCount(0);
    await db.user.update({ where: { id: user.id }, data: { role: "ADMIN" } });
  } finally { await user.dispose(); }
});
