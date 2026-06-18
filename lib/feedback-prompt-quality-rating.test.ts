import { describe, expect, it } from "vitest";

import {
  parseFeedbackPromptQualityRating,
  promptQualityRatingDisplayLabel,
  promptQualityRatingExportLabel,
  promptQualityRatingLabel,
  rawPromptQualityRating,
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

describe("promptQualityRatingDisplayLabel", () => {
  it("uses tier labels for known values and raw text otherwise", () => {
    expect(promptQualityRatingDisplayLabel({ prompt_quality_rating: "top_10" })).toBe(
      "Top 10%",
    );
    expect(promptQualityRatingDisplayLabel({ prompt_quality_rating: "standard" })).toBe(
      "standard",
    );
    expect(rawPromptQualityRating({ prompt_quality_rating: "standard" })).toBe("standard");
  });

  it("exports any stored label", () => {
    expect(
      promptQualityRatingExportLabel({ prompt_quality_rating: "middle_80" }),
    ).toBe("middle_80");
  });
});

describe("promptQualityRatingLabel", () => {
  it("uses human-readable labels", () => {
    expect(promptQualityRatingLabel("top_10")).toBe("Top 10%");
    expect(promptQualityRatingLabel("bottom_10")).toBe("Bottom 10%");
  });
});
