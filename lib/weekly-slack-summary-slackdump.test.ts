import { describe, expect, it } from "vitest";
import { parseSlackdumpArchiveProgressLine } from "@/lib/weekly-slack-summary-slackdump";

describe("parseSlackdumpArchiveProgressLine", () => {
  it("detects rate limits and channel progress from slackdump stderr", () => {
    expect(
      parseSlackdumpArchiveProgressLine(
        "error: slack rate limit exceeded, retry after 10s",
      ),
    ).toBe("Slack rate limit — waiting…");
    expect(
      parseSlackdumpArchiveProgressLine("result: <C0A2HQYG196>"),
    ).toBe("Fetching C0A2HQYG196…");
    expect(
      parseSlackdumpArchiveProgressLine("result: <Thread[C0A36BAL3DX:1779236547.199229]>"),
    ).toBe("Fetching threads in C0A36BAL3DX…");
  });
});
