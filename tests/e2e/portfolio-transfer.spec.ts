import { expect, test, type Page } from "@playwright/test";
import { base32 } from "@better-auth/utils/base32";
import { createOTP } from "@better-auth/utils/otp";
import { fileURLToPath } from "node:url";
import { getDb } from "../../src/lib/db";
import { financeFixture } from "../support/finance-fixture";
import { masterDataFixture } from "../support/master-data-fixture";

const db = getDb();

async function signIn(page: Page, fixture: Awaited<ReturnType<typeof masterDataFixture>>) {
  await page.goto("/immobilien");
  await page.getByLabel("E-Mail-Adresse").fill(fixture.email);
  await page.getByLabel("Passwort", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Anmelden", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Zwei-Faktor-Schutz einrichten" })).toBeVisible();
  await page.getByLabel("Passwort", { exact: true }).fill(fixture.password);
  await page.getByRole("button", { name: "Schlüssel erstellen" }).click();
  const secret = await page.getByTestId("totp-secret").innerText();
  await page.getByRole("checkbox").check();
  await page.getByLabel("Code aus der Authenticator-App").fill(await createOTP(base32.decode(secret)).totp());
  await page.getByRole("button", { name: "MFA aktivieren" }).click();
  await expect(page.getByRole("heading", { name: "Arbeitsbereich" })).toBeVisible();
}

test("speichert Finanzierung v2, exportiert nur Summen und übernimmt einen ImmoRadar-Kandidaten idempotent", async ({ page }) => {
  test.setTimeout(90_000);
  const fixture = await masterDataFixture(true);
  try {
    const { propertyId } = await financeFixture(fixture.id, fixture.prefix);
    await signIn(page, fixture);

    await page.goto("/immobilien/" + propertyId);
    await page.getByLabel("Stand vom").fill("2026-12-18");
    await page.getByLabel("Darlehensstand, €").fill("100000.00");
    await page.getByLabel("Kreditrate pro Monat, €").fill("600.00");
    await page.getByLabel("Laufende Eigentümerkosten pro Monat, €").fill("100.00");
    await page.getByRole("button", { name: "Finanzierung Version 2 speichern" }).click();
    await expect(page.getByRole("status")).toHaveText("Finanzierungsangaben Version 2 gespeichert.");
    const financing = await db.property.findUniqueOrThrow({ where: { id: propertyId }, select: { bankFinancing: true } });
    expect(financing.bankFinancing).toMatchObject({ version: 2, monthlyOwnerCosts: "100.00", rentIsNet: false });

    const exported = await page.request.get("/api/portfolio-summary");
    expect(exported.status()).toBe(200);
    expect(exported.headers()["cache-control"]).toBe("private, no-store");
    const summary = await exported.json();
    expect(summary).toMatchObject({ format: "portfolio-summary", version: 1, complete: false, monthly_surplus: null });
    expect(JSON.stringify(summary)).not.toContain(fixture.prefix);

    await page.goto("/ankauf/kandidaten");
    const sample = fileURLToPath(new URL("../../docs/examples/purchase-candidate-v1.json", import.meta.url));
    await page.locator('input[name="candidate"]').setInputFiles(sample);
    await page.getByRole("button", { name: "Datei prüfen und speichern" }).click();
    await expect(page.getByRole("heading", { name: "Vorprüfung · Beispielstadt" })).toBeVisible();
    await page.getByLabel("Straße").fill("Beispielstraße");
    await page.getByLabel("Hausnummer").fill("2");
    await page.getByLabel("Postleitzahl").fill("12345");
    await page.getByLabel("Objektart").selectOption("MULTI_FAMILY");
    await page.getByRole("button", { name: "Pflichtangaben prüfen und Kaufprojekt anlegen" }).press("Enter");
    await expect(page.getByRole("status")).toContainText("Kaufprojekt wurde einmalig angelegt");
    await expect(page.getByRole("link", { name: /ImmoRadar · Beispielstadt öffnen/ })).toBeVisible();
  } finally {
    await fixture.dispose();
  }
});

test.afterAll(() => db.$disconnect());
