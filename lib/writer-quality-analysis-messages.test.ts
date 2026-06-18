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

  it("includes attachment fallback, nested blocks, and uploaded file names", () => {
    const data = JSON.stringify({
      attachments: [
        {
          fallback: "Forwarded message from Peter Zhao",
          text: "Please review this expert's work",
          blocks: [
            {
              type: "rich_text",
              elements: [
                {
                  type: "rich_text_section",
                  elements: [{ type: "text", text: "BBC article link" }],
                },
              ],
            },
          ],
        },
      ],
      files: [
        {
          name: "Offboarding combined reports — Toby Belfield.pdf",
          title: "Offboarding combined reports — Toby Belfield.pdf",
        },
      ],
    });

    const text = enrichSlackMessageText("", data);
    expect(text).toContain("Forwarded message from Peter Zhao");
    expect(text).toContain("Please review this expert's work");
    expect(text).toContain("BBC article link");
    expect(text).toContain("Offboarding combined reports — Toby Belfield.pdf");
  });
});
