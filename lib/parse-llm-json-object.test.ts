import { describe, expect, it } from "vitest";
import { parseLlmJsonObject } from "./parse-llm-json-object";

describe("parseLlmJsonObject", () => {
  it("parses fenced JSON", () => {
    const raw = '```json\n{"overview":"ok","strengths":[],"improvements":[]}\n```';
    expect(parseLlmJsonObject(raw)).toEqual({
      overview: "ok",
      strengths: [],
      improvements: [],
    });
  });

  it("parses JSON with leading prose", () => {
    const raw =
      'Here is the analysis:\n{"overview":"ok","strengths":[{"title":"a","body":"b"}],"improvements":[{"title":"c","body":"d"}]}';
    const parsed = parseLlmJsonObject(raw) as {
      overview: string;
      strengths: unknown[];
      improvements: unknown[];
    };
    expect(parsed.overview).toBe("ok");
    expect(parsed.strengths).toHaveLength(1);
    expect(parsed.improvements).toHaveLength(1);
  });

  it("repairs trailing commas", () => {
    const raw = '{"overview":"ok","strengths":[{"title":"a","body":"b",}],"improvements":[],}';
    expect(parseLlmJsonObject(raw)).toMatchObject({
      overview: "ok",
      strengths: [{ title: "a", body: "b" }],
    });
  });
});
