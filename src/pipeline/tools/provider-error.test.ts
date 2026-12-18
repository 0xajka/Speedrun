import { describe, expect, it } from "vitest";
import { ProviderError, providerErrorFrom, SPEND_LIMIT_CODE } from "./provider-error.ts";

const NOW = Date.parse("2026-12-04T12:00:00Z");

const reply = (status: number, body: BodyInit | null, retryAfter?: string) =>
  new Response(body, {
    status,
    headers: retryAfter === undefined ? {} : new Headers([["retry-after", retryAfter]]),
  });

describe("providerErrorFrom", () => {
  it.each([
    ["no header", undefined, null],
    ["a blank header", "  ", null],
    ["seconds", "2", 2000],
    ["a negative number of seconds", "-5", 0],
    ["a date ahead", "Fri, 04 Dec 2026 12:00:30 GMT", 30_000],
    ["a date already past", "Fri, 04 Dec 2026 11:59:00 GMT", 0],
    ["text that is no number or date", "soon", null],
  ])("reads the wait from Retry-After given %s", async (_case, header, waitMs) => {
    const error = await providerErrorFrom("vendor", reply(429, "slow down", header), NOW);
    expect(error.retryAfterMs).toBe(waitMs);
    expect(error.status).toBe(429);
  });

  it.each([
    ["the spend-limit code anywhere in the body", `quota: ${SPEND_LIMIT_CODE}`, SPEND_LIMIT_CODE],
    ["an error code", JSON.stringify({ error: { code: "invalid_api_key" } }), "invalid_api_key"],
    ["an error type", JSON.stringify({ error: { type: "overloaded_error" } }), "overloaded_error"],
    ["a numeric code", JSON.stringify({ error: { code: 7 } }), null],
    ["an error that is only text", JSON.stringify({ error: "bad" }), null],
    ["an error with neither code nor type", JSON.stringify({ error: { message: "m" } }), null],
    ["no error field", JSON.stringify({ ok: false }), null],
    ["JSON null", "null", null],
    ["an HTML error page", "<html>bad gateway</html>", null],
  ])("reads the code from %s", async (_case, body, code) => {
    expect((await providerErrorFrom("vendor", reply(400, body), NOW)).code).toBe(code);
  });

  it("names the provider and status, and keeps at most 300 characters of the body", async () => {
    const error = await providerErrorFrom("Cartesia", reply(500, "x".repeat(400)), NOW);
    expect(error).toBeInstanceOf(ProviderError);
    expect(error.message).toBe(`Cartesia returned 500: ${"x".repeat(300)}`);
  });

  it("still makes an error when the body cannot be read", async () => {
    const broken = new ReadableStream({
      start(controller) {
        controller.error(new Error("connection reset"));
      },
    });
    const error = await providerErrorFrom("vendor", reply(502, broken), NOW);
    expect(error.message).toBe("vendor returned 502: ");
    expect(error.code).toBeNull();
  });
});
