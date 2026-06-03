import { describe, expect, it } from "vitest";
import {
  formatOpenclawWorldBodyForPrompt,
  normalizeOpenclawWorldBodyInput,
  serializeOpenclawWorldBody,
} from "@/lib/openclaw-world-body";

describe("normalizeOpenclawWorldBodyInput", () => {
  it("keeps text bodies as text", () => {
    const out = normalizeOpenclawWorldBodyInput({
      body: "Hello world",
    });
    expect(out.bodyFormat).toBe("text");
    expect(out.body).toBe("Hello world");
  });

  it("accepts JSON objects and pretty-prints", () => {
    const out = normalizeOpenclawWorldBodyInput({
      body: { persona: "Ada", env: "bash" },
      bodyFormat: "json",
    });
    expect(out.bodyFormat).toBe("json");
    expect(out.body).toBe(
      JSON.stringify({ persona: "Ada", env: "bash" }, null, 2),
    );
  });

  it("validates JSON strings when format is json", () => {
    expect(() =>
      normalizeOpenclawWorldBodyInput({
        body: "[1,2]",
        bodyFormat: "json",
      }),
    ).toThrow(/object/);
  });
});

describe("serializeOpenclawWorldBody", () => {
  it("rejects arrays at top level for json format", () => {
    expect(() => serializeOpenclawWorldBody("[]", "json")).toThrow(/object/);
  });
});

describe("formatOpenclawWorldBodyForPrompt", () => {
  it("pretty-prints stored json bodies", () => {
    const stored = JSON.stringify({ a: 1 });
    expect(formatOpenclawWorldBodyForPrompt(stored, "json")).toBe(
      JSON.stringify({ a: 1 }, null, 2),
    );
  });
});
