import { describe, expect, it } from "vitest";
import { parseOffboardingFetchJson } from "@/lib/offboarding-review-fetch";

describe("parseOffboardingFetchJson", () => {
  it("throws a clear error for empty JSON bodies", async () => {
    const res = new Response("", { status: 500 });
    await expect(parseOffboardingFetchJson(res)).rejects.toThrow(
      "empty response body",
    );
  });

  it("parses valid JSON", async () => {
    const res = new Response(JSON.stringify({ ok: true }), { status: 200 });
    await expect(parseOffboardingFetchJson<{ ok: boolean }>(res)).resolves.toEqual({
      ok: true,
    });
  });
});
