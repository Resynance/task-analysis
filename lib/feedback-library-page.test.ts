import { describe, expect, it } from "vitest";
import {
  feedbackAuthorLabel,
  parseFeedbackPromptQualityFilter,
  parseFeedbackSortParams,
  sortFeedbackMetaRows,
  type FeedbackLibraryMetaRow,
} from "@/lib/feedback-library-page";
import {
  getFeedbackQaOutcome,
  matchesFeedbackQaOutcomeFilter,
  parseFeedbackQaOutcomeFilter,
} from "@/lib/feedback-qa-outcome";

const sampleMeta = (
  overrides: Partial<FeedbackLibraryMetaRow> & Pick<FeedbackLibraryMetaRow, "id">,
): FeedbackLibraryMetaRow => ({
  projectKey: "samples",
  envKey: "harbor",
  score: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z"),
  analyzedAt: null,
  createdById: null,
  createdByName: "Alice",
  createdByEmail: null,
  extra: null,
  ...overrides,
});

describe("feedback-library-page", () => {
  it("parses sort, quality rating, and QA outcome URL params", () => {
    expect(parseFeedbackSortParams({ sort: "score", order: "asc" })).toEqual({
      sort: "score",
      order: "asc",
    });
    expect(parseFeedbackPromptQualityFilter({ rating: "top_10" })).toBe("top_10");
    expect(parseFeedbackPromptQualityFilter({})).toBe("all");
    expect(parseFeedbackQaOutcomeFilter({ outcome: "approved" })).toBe("approved");
    expect(parseFeedbackQaOutcomeFilter({ outcome: "classified" })).toBe("classified");
  });

  it("sorts by createdAt and score", () => {
    const rows = [
      sampleMeta({
        id: "a",
        createdAt: new Date("2026-01-03T00:00:00.000Z"),
        score: "POOR",
      }),
      sampleMeta({
        id: "b",
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        score: "EXCELLENT",
      }),
    ];

    expect(sortFeedbackMetaRows(rows, "createdAt", "desc").map((row) => row.id)).toEqual([
      "a",
      "b",
    ]);
    expect(sortFeedbackMetaRows(rows, "score", "desc").map((row) => row.id)).toEqual([
      "b",
      "a",
    ]);
  });

  it("filters QA outcomes", () => {
    expect(matchesFeedbackQaOutcomeFilter("approved", "approved")).toBe(true);
    expect(matchesFeedbackQaOutcomeFilter("unknown", "classified")).toBe(false);
    expect(matchesFeedbackQaOutcomeFilter("rejected", "classified")).toBe(true);
    expect(getFeedbackQaOutcome({ is_positive: true })).toBe("approved");
  });

  it("builds author labels with fallbacks", () => {
    expect(
      feedbackAuthorLabel({
        createdByName: "",
        createdByEmail: "bob@example.com",
        createdById: "u1",
      }),
    ).toBe("bob@example.com");
  });
});
