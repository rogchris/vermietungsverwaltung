import { z } from "zod";
const configuration = z
  .object({
    AI_ENABLED: z.literal("true"),
    AI_PROVIDER: z.enum(["hetzner", "openai-compatible"]).default("hetzner"),
    AI_BASE_URL: z.url({ protocol: /^https$/ }).default("https://inference.hetzner.com/v1"),
    AI_API_KEY: z.string().trim().min(1),
    AI_MODEL: z.string().trim().min(1).max(150),
    AI_TIMEOUT_MS: z.coerce.number().int().min(500).max(60000).default(15000),
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(4096).default(800),
  })
  .refine((c) => {
    const u = new URL(c.AI_BASE_URL);
    return (
      !u.username &&
      !u.password &&
      !u.search &&
      !u.hash &&
      (c.AI_PROVIDER !== "hetzner" || u.origin === "https://inference.hetzner.com")
    );
  });
export type Usage = { input?: number; output?: number; cost?: number };
type Result<T> =
  { status: "ok"; value: T; usage: Usage } | { status: "disabled" | "timeout" | "limited" | "invalid" | "unavailable" };
export interface AI {
  generate<T>(prompt: string, schema: z.ZodType<T>, format: "text" | "json"): Promise<Result<T>>;
}
const response = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().max(24000) }) })).min(1),
  usage: z
    .object({
      prompt_tokens: z.int().nonnegative().optional(),
      completion_tokens: z.int().nonnegative().optional(),
      cost: z.number().nonnegative().optional(),
    })
    .optional(),
});
export function provider(env: Record<string, string | undefined> = process.env, request = fetch): AI | null {
  if (env.AI_PROVIDER === "openai-compatible" && !env.AI_BASE_URL) return null;
  const config = configuration.safeParse(env);
  if (!config.success) return null;
  const c = config.data;
  return {
    async generate<T>(prompt: string, schema: z.ZodType<T>, format: "text" | "json"): Promise<Result<T>> {
      if (prompt.length > 8000) return { status: "limited" };
      const signal = AbortSignal.timeout(c.AI_TIMEOUT_MS);
      try {
        const r = await request(c.AI_BASE_URL.replace(/\/$/, "") + "/chat/completions", {
          method: "POST",
          signal,
          redirect: "error",
          cache: "no-store",
          headers: { Authorization: "Bearer " + c.AI_API_KEY, "Content-Type": "application/json" },
          body: JSON.stringify({
            model: c.AI_MODEL,
            max_tokens: c.AI_MAX_OUTPUT_TOKENS,
            messages: [{ role: "user", content: prompt }],
            ...(format === "json" ? { response_format: { type: "json_object" } } : {}),
          }),
        });
        if (!r.ok) return { status: r.status === 429 ? "limited" : "unavailable" };
        const body = response.safeParse(await r.json());
        if (!body.success) return { status: "invalid" };
        const { choices, usage } = body.data;
        const text = choices[0].message.content;
        let value: unknown = text;
        if (format === "json") {
          try {
            value = JSON.parse(text);
          } catch {
            return { status: "invalid" };
          }
        }
        const parsed = schema.safeParse(value);
        return parsed.success
          ? {
              status: "ok",
              value: parsed.data,
              usage: { input: usage?.prompt_tokens, output: usage?.completion_tokens, cost: usage?.cost },
            }
          : { status: "invalid" };
      } catch {
        return { status: signal.aborted ? "timeout" : "unavailable" };
      }
    },
  };
}
