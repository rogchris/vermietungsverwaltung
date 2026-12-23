import { expect, it } from "vitest";
import { contentSecurityPolicy } from "@/lib/csp";

it("erlaubt Skripte nur mit Nonce und sperrt Einbettung und Plugins", () => {
  const policy = contentSecurityPolicy("dGVzdA==");
  expect(policy).toContain("script-src 'self' 'nonce-dGVzdA==' 'strict-dynamic'");
  expect(policy).not.toContain("unsafe-eval");
  expect(policy).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  expect(policy).toContain("object-src 'none'");
  expect(policy).toContain("frame-ancestors 'none'");
  expect(policy).toContain("base-uri 'none'");
});

it("erlaubt eval nur in der Entwicklung", () => {
  expect(contentSecurityPolicy("eA==", true)).toContain("'unsafe-eval'");
});
