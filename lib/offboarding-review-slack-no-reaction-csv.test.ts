import { describe, expect, it } from "vitest";
import {
  buildOffboardingSlackNoReactionCsv,
  offboardingSlackNoReactionCsvFilename,
} from "@/lib/offboarding-review-slack-no-reaction-csv";

describe("buildOffboardingSlackNoReactionCsv", () => {
  it("includes generation date metadata and user rows", () => {
    const csv = buildOffboardingSlackNoReactionCsv({
      generatedAtIso: "2026-06-03T20:00:00.000Z",
      rows: [
        {
          displayName: "Milly Weng",
          email: "milly@example.com",
          threadUrl:
            "https://fleet-ai.slack.com/archives/C123/p1717200000000000?thread_ts=1717200000.000000",
        },
      ],
    });

    expect(csv).toContain("report_generated_at,2026-06-03T20:00:00.000Z");
    expect(csv).toContain("name,email,slack_thread_url");
    expect(csv).toContain("Milly Weng,milly@example.com,");
    expect(csv).toContain("thread_ts=1717200000.000000");
  });

  it("escapes commas and quotes in cells", () => {
    const csv = buildOffboardingSlackNoReactionCsv({
      generatedAtIso: "2026-06-03T20:00:00.000Z",
      rows: [
        {
          displayName: 'User "A", Jr.',
          email: null,
          threadUrl: "https://example.com/thread",
        },
      ],
    });

    expect(csv).toContain('"User ""A"", Jr.",,https://example.com/thread');
  });
});

describe("offboardingSlackNoReactionCsvFilename", () => {
  it("uses the generation date stamp", () => {
    expect(offboardingSlackNoReactionCsvFilename("2026-06-03T20:00:00.000Z")).toBe(
      "offboarding-no-reaction-threads-2026-06-03.csv",
    );
  });
});
