import { describe, expect, it } from "vitest";
import {
  normalizeManualSlackUserIds,
  parseManualSlackUserIdsInput,
} from "@/lib/core-team-applications-slack-user-ids";

describe("core-team-applications-slack-user-ids", () => {
  it("normalizes bare ids and mention tokens", () => {
    expect(
      normalizeManualSlackUserIds(["u123abc", "<@U456DEF|Jane>", "  ", "U123ABC"]),
    ).toEqual(["U123ABC", "U456DEF"]);
  });

  it("parses comma- and whitespace-separated input", () => {
    expect(parseManualSlackUserIdsInput("U0123456, <@U0789ABC> U0ABCDEF")).toEqual([
      "U0123456",
      "U0789ABC",
      "U0ABCDEF",
    ]);
  });

  it("drops invalid tokens", () => {
    expect(parseManualSlackUserIdsInput("not-an-id, U0VALID1")).toEqual(["U0VALID1"]);
  });
});
