import { describe, expect, it } from "vitest";

import {
  extractOuterJsonObject,
  extractScoredAnalysisJsonObject,
} from "./extract-outer-json-object";

describe("extractOuterJsonObject", () => {
  it("extracts first balanced object", () => {
    const raw = 'prefix {"score":"poor","rationale":"ok"}';
    expect(extractOuterJsonObject(raw)).toBe('{"score":"poor","rationale":"ok"}');
  });

  it("does not treat } inside a string as object end", () => {
    const inner = '{"score":"average","rationale":"Use } carefully."}';
    const raw = `Here you go: ${inner} trailing`;
    expect(extractOuterJsonObject(raw)).toBe(inner);
  });

  it("throws when no opening brace", () => {
    expect(() => extractOuterJsonObject("no json")).toThrow(
      "Model did not return a JSON object",
    );
  });

  it("throws on truncated object", () => {
    expect(() => extractOuterJsonObject('{"a":1')).toThrow(
      "Incomplete JSON object",
    );
  });
});

describe("extractScoredAnalysisJsonObject", () => {
  it("prefers the scored object over preamble garbage", () => {
    const raw =
      '{" with rationale about being clear but too scripted.{"score":"average","rationale":"The prompt is clear."}';
    expect(extractScoredAnalysisJsonObject(raw)).toBe(
      '{"score":"average","rationale":"The prompt is clear."}',
    );
  });

  it("uses the last complete scored object when multiple exist", () => {
    const raw =
      '{"score":"poor","rationale":"draft"} then {"score":"excellent","rationale":"final"}';
    expect(extractScoredAnalysisJsonObject(raw)).toBe(
      '{"score":"excellent","rationale":"final"}',
    );
  });
});
