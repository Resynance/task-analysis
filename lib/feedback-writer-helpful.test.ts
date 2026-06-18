import { describe, expect, it } from "vitest";

import {
  getFeedbackWriterHelpful,
  matchesFeedbackWriterHelpfulFilter,
  parseFeedbackWriterHelpfulFilter,
  writerHelpfulFromFeedbackData,
} from "./feedback-writer-helpful";

describe("getFeedbackWriterHelpful", () => {
  it("reads top-level is_helpful", () => {
    expect(getFeedbackWriterHelpful({ is_helpful: true })).toBe("helpful");
    expect(getFeedbackWriterHelpful({ is_helpful: false })).toBe("not_helpful");
    expect(getFeedbackWriterHelpful({ is_helpful: "not_helpful" })).toBe("not_helpful");
  });

  it("reads nested feedback_data", () => {
    expect(
      getFeedbackWriterHelpful({
        feedback_data: { writer_found_feedback_helpful: true },
      }),
    ).toBe("helpful");
  });

  it("returns null when absent", () => {
    expect(getFeedbackWriterHelpful({ is_positive: true })).toBeNull();
    expect(getFeedbackWriterHelpful(null)).toBeNull();
  });
});

describe("writerHelpfulFromFeedbackData", () => {
  it("parses helpful aliases", () => {
    expect(writerHelpfulFromFeedbackData({ is_helpful: "helpful" })).toBe(true);
    expect(writerHelpfulFromFeedbackData({ found_feedback_helpful: false })).toBe(false);
  });
});

describe("parseFeedbackWriterHelpfulFilter", () => {
  it("parses URL filter values", () => {
    expect(parseFeedbackWriterHelpfulFilter({ helpful: "helpful" })).toBe("helpful");
    expect(parseFeedbackWriterHelpfulFilter({ helpful: "rated" })).toBe("rated");
    expect(parseFeedbackWriterHelpfulFilter({})).toBe("all");
  });

  it("matches ratings", () => {
    expect(matchesFeedbackWriterHelpfulFilter("helpful", "rated")).toBe(true);
    expect(matchesFeedbackWriterHelpfulFilter(null, "rated")).toBe(false);
    expect(matchesFeedbackWriterHelpfulFilter(null, "unrated")).toBe(true);
  });
});
