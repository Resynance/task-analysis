import { describe, expect, it } from "vitest";
import {
  pangramAiScorePercent,
  parsePangramDetectionResponse,
  topPangramWindows,
} from "@/lib/pangram-ai-detection";

describe("pangram AI detection", () => {
  it("parses a v3 response and maps fraction_ai to a 0–100 score", () => {
    const result = parsePangramDetectionResponse({
      headline: "AI Detected",
      prediction_short: "Mixed",
      prediction: "We are confident that this document is mixed.",
      fraction_ai: 0.7,
      fraction_ai_assisted: 0.2,
      fraction_human: 0.1,
      windows: [
        {
          text: "Generated intro",
          label: "AI-Generated",
          ai_assistance_score: 0.85,
          confidence: "High",
          start_index: 0,
          end_index: 15,
        },
        {
          text: "Human outro",
          label: "Human",
          ai_assistance_score: 0.05,
          confidence: "High",
          start_index: 16,
          end_index: 26,
        },
      ],
    });

    expect(result.error).toBeNull();
    expect(result.headline).toBe("AI Detected");
    expect(result.predictionShort).toBe("Mixed");
    expect(pangramAiScorePercent(result)).toBe(70);
    expect(topPangramWindows(result, 1)[0]?.label).toBe("AI-Generated");
  });

  it("returns an error for invalid payloads", () => {
    const result = parsePangramDetectionResponse({ message: "Invalid API key" });
    expect(result.error).toBe("Invalid API key");
    expect(pangramAiScorePercent(result)).toBe(0);
  });
});
