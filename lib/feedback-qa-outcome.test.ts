import { describe, expect, it } from "vitest";

import { getFeedbackQaOutcome, matchesFeedbackQaOutcomeFilter, parseFeedbackQaOutcomeFilter, parseExplicitIsPositive, feedbackIsPositiveExportLabel } from "./feedback-qa-outcome";

describe("getFeedbackQaOutcome", () => {
  it("returns unknown for non-objects", () => {
    expect(getFeedbackQaOutcome(null)).toBe("unknown");
    expect(getFeedbackQaOutcome(undefined)).toBe("unknown");
    expect(getFeedbackQaOutcome("x")).toBe("unknown");
    expect(getFeedbackQaOutcome([])).toBe("unknown");
  });

  it("reads is_positive", () => {
    expect(getFeedbackQaOutcome({ is_positive: true })).toBe("approved");
    expect(getFeedbackQaOutcome({ is_positive: "true" })).toBe("approved");
    expect(getFeedbackQaOutcome({ is_positive: false })).toBe("rejected");
    expect(getFeedbackQaOutcome({ is_positive: "false" })).toBe("rejected");
  });

  it("parses outcome filters", () => {
    expect(parseFeedbackQaOutcomeFilter({ outcome: "rejected" })).toBe("rejected");
    expect(matchesFeedbackQaOutcomeFilter("unknown", "unknown")).toBe(true);
    expect(matchesFeedbackQaOutcomeFilter("approved", "classified")).toBe(true);
  });

  it("parses explicit is_positive for export", () => {
    expect(parseExplicitIsPositive({ is_positive: true })).toBe(true);
    expect(parseExplicitIsPositive({ is_positive: "false" })).toBe(false);
    expect(parseExplicitIsPositive({})).toBeNull();
    expect(feedbackIsPositiveExportLabel(true)).toBe("true");
    expect(feedbackIsPositiveExportLabel(false)).toBe("false");
  });

  it("treats rejection fields as rejected when is_positive absent", () => {
    expect(getFeedbackQaOutcome({ rejection_reason: "bad" })).toBe("rejected");
    expect(getFeedbackQaOutcome({ rejection_reason_label: "X" })).toBe("rejected");
    expect(getFeedbackQaOutcome({ rejection_reason: "  " })).toBe("unknown");
  });
});
