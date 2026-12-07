import { expect, test } from "@playwright/test";

test("liefert Seiten mit Nonce-CSP und ohne CSP-Verstöße aus", async ({ page }) => {
  const violations: string[] = [];
  page.on("console", (message) => {
    if (/Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  const response = await page.goto("/anmelden");
  const policy = response?.headers()["content-security-policy"] ?? "";
  const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
  expect(nonce).toBeTruthy();
  expect(policy).toContain("frame-ancestors 'none'");

  await expect(page.getByRole("button", { name: "Anmelden", exact: true })).toBeVisible();
  const scripts = await page.locator("script").evaluateAll((nodes) => nodes.map((node) => (node as HTMLScriptElement).nonce));
  expect(scripts.length).toBeGreaterThan(0);
  expect(scripts.every((value) => value === nonce)).toBe(true);

  const second = await page.request.get("/anmelden");
  expect(second.headers()["content-security-policy"]).not.toBe(policy);
  expect(violations).toEqual([]);
});
