import { describe, expect, it } from "vitest";

import {
  parseFeedbackPromptQualityRating,
  promptQualityRatingLabel,
} from "./feedback-prompt-quality-rating";

describe("parseFeedbackPromptQualityRating", () => {
  it("returns null for missing or invalid extra", () => {
    expect(parseFeedbackPromptQualityRating(null)).toBeNull();
    expect(parseFeedbackPromptQualityRating({})).toBeNull();
    expect(parseFeedbackPromptQualityRating({ prompt_quality_rating: "" })).toBeNull();
    expect(parseFeedbackPromptQualityRating({ prompt_quality_rating: "standard" })).toBeNull();
  });

  it("parses top and bottom 10 values from CSV", () => {
    expect(
      parseFeedbackPromptQualityRating({ prompt_quality_rating: "top_10" }),
    ).toBe("top_10");
    expect(
      parseFeedbackPromptQualityRating({ prompt_quality_rating: "BOTTOM_10" }),
    ).toBe("bottom_10");
    expect(
      parseFeedbackPromptQualityRating({ prompt_quality_rating: " top10 " }),
    ).toBe("top_10");
  });
});

describe("promptQualityRatingLabel", () => {
  it("uses human-readable labels", () => {
    expect(promptQualityRatingLabel("top_10")).toBe("Top 10%");
    expect(promptQualityRatingLabel("bottom_10")).toBe("Bottom 10%");
  });
});
