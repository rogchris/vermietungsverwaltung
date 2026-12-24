import { expect, it } from "vitest";
import { z } from "zod";
import { provider } from "../../src/modules/ai/provider";

const config = { AI_ENABLED: "true", AI_API_KEY: "synthetic-token", AI_MODEL: "test" };

it.each([
  [401, "unauthorized"],
  [429, "limited"],
  [503, "provider-error"],
  [400, "rejected"],
])("ordnet HTTP %i sicher zu", async (code, status) => {
  const ai = provider(config, async () => new Response("Interne Fehlerdetails", { status: code }))!;
  expect(await ai.generate("synthetisch", z.string(), "text")).toEqual({ status });
});

it("unterscheidet abgeschnittene Ausgaben von ungültigem JSON", async () => {
  const cut = provider(config, async () =>
    Response.json({ choices: [{ finish_reason: "length", message: { content: null } }] }),
  )!;
  const invalid = provider(config, async () => new Response("kein JSON"))!;
  expect(await cut.generate("synthetisch", z.object({}), "json")).toEqual({ status: "output-limit" });
  expect(await invalid.generate("synthetisch", z.object({}), "json")).toEqual({ status: "invalid" });
});
