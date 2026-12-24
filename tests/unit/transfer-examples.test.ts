import { readFile } from "node:fs/promises";
import { expect, it } from "vitest";
import { candidateSchema } from "../../src/modules/portfolio-transfer/candidate-schema";
import { portfolioSummarySchema } from "../../src/modules/portfolio-transfer/portfolio-summary";

it("validates the shared portfolio-summary v1 example", async () => {
  const json = await readFile(new URL("../../docs/examples/portfolio-summary-v1.json", import.meta.url), "utf8");
  expect(portfolioSummarySchema.parse(JSON.parse(json))).toMatchObject({ format: "portfolio-summary", version: 1, complete: true });
});

it("validates the shared purchase-candidate v1 example without changing its values", async () => {
  const json = await readFile(new URL("../../docs/examples/purchase-candidate-v1.json", import.meta.url), "utf8");
  const parsed = candidateSchema.parse(JSON.parse(json));
  expect(parsed.format).toBe("purchase-candidate");
  expect(parsed.results.actual_rent?.normal.monthly_cashflow).toBe("416.00");
  expect(parsed.listing.actual_monthly_cold_rent).toBe("3500.00");
});
