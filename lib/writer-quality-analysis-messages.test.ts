import { describe, expect, it } from "vitest";
import { enrichSlackMessageText } from "@/lib/writer-quality-analysis-messages";

describe("writer-quality-analysis-messages", () => {
  it("pulls email and expert URL from bot message blocks", () => {
    const data = JSON.stringify({
      subtype: "bot_message",
      text: "Writer quality alert — Henry Gardiner",
      blocks: [
        {
          type: "context",
          elements: [
            {
              type: "mrkdwn",
              text: "*Contact:* `<mailto:henrygdnr@gmail.com|henrygdnr@gmail.com>`",
            },
            {
              type: "mrkdwn",
              text: "<https://fleetai.com/dashboard/data/experts/c0b33fd1-7a38-4fe6-9b1e-8279dc63f4da|Open expert dashboard>",
            },
          ],
        },
      ],
      attachments: [
        {
          title_link:
            "https://fleetai.com/dashboard/data/experts/c0b33fd1-7a38-4fe6-9b1e-8279dc63f4da",
        },
      ],
    });

    const text = enrichSlackMessageText(
      "Writer quality alert — Henry Gardiner",
      data,
    );
    expect(text).toContain("henrygdnr@gmail.com");
    expect(text).toContain("c0b33fd1-7a38-4fe6-9b1e-8279dc63f4da");
  });
});
