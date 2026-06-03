import { describe, expect, it } from "vitest";
import {
  buildWeeklySlackSummaryPdfHtml,
  markdownSummaryToHtml,
} from "@/lib/weekly-slack-summary-pdf";
import type { WeeklySlackSummaryChannelResult } from "@/lib/weekly-slack-summary-types";

describe("weekly-slack-summary-pdf", () => {
  it("converts basic markdown", () => {
    const html = markdownSummaryToHtml(
      "## Highlights\n\n- First item\n- **Bold** point\n\nParagraph with [link](https://example.com).",
    );
    expect(html).toContain("<h3>Highlights</h3>");
    expect(html).toContain("<li>First item</li>");
    expect(html).toContain("<strong>Bold</strong>");
    expect(html).toContain('href="https://example.com"');
  });

  it("builds HTML for selected channels only", () => {
    const channel: WeeklySlackSummaryChannelResult = {
      channelName: "ext-fleet-task-designers",
      channelId: "C1",
      messageCountInWindow: 12,
      uniqueAuthors: 4,
      transcriptIncluded: 12,
      transcriptTruncated: false,
      summaryMarkdown: "## Week\n\nQuiet week.",
    };
    const html = buildWeeklySlackSummaryPdfHtml({
      report: {
        windowDays: 7,
        windowStartIso: "2026-05-12T00:00:00.000Z",
        windowEndIso: "2026-05-19T00:00:00.000Z",
        fetchedFromSlack: false,
        archiveUpdatedAtIso: null,
      },
      channels: [channel],
      generatedAtIso: "2026-05-19T12:00:00.000Z",
    });
    expect(html).toContain("#ext-fleet-task-designers");
    expect(html).toContain("Quiet week");
    expect(html).not.toContain("ext-fleet-task-designers-qa");
  });
});
