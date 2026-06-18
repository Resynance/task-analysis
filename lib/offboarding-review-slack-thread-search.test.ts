import { describe, expect, it } from "vitest";
import {
  buildOffboardingSlackSearchTerms,
  buildSlackThreadPermalink,
  findOffboardingSlackThreadForUser,
} from "@/lib/offboarding-review-slack-thread-search";
import type { WeeklySlackMessageRow } from "@/lib/weekly-slack-summary-messages";

function msg(
  ts: number,
  text: string,
  threadTs: string | null = null,
): WeeklySlackMessageRow {
  return {
    id: ts,
    ts,
    userId: "U1",
    text,
    threadTs,
    parentId: threadTs ? 1 : null,
  };
}

describe("buildOffboardingSlackSearchTerms", () => {
  it("includes display name, csv name, email, and email local part", () => {
    const terms = buildOffboardingSlackSearchTerms({
      matchedDisplayName: "Jane Doe",
      csvName: "Jane D.",
      csvEmail: "jane.doe@example.com",
    });
    expect(terms).toContain("jane doe");
    expect(terms).toContain("jane.doe@example.com");
    expect(terms).toContain("jane.doe");
  });
});

describe("buildSlackThreadPermalink", () => {
  it("builds a thread permalink with thread_ts query param", () => {
    expect(
      buildSlackThreadPermalink({
        channelId: "C0B6RPA9KL7",
        threadTs: "1779754461.423369",
        workspace: "fleet-ai",
      }),
    ).toBe(
      "https://fleet-ai.slack.com/archives/C0B6RPA9KL7/p1779754461423369?thread_ts=1779754461.423369&cid=C0B6RPA9KL7",
    );
  });
});

describe("findOffboardingSlackThreadForUser", () => {
  it("returns null when no terms are available", () => {
    expect(
      findOffboardingSlackThreadForUser([], {
        matchedDisplayName: null,
        csvName: null,
        csvEmail: null,
      }),
    ).toBeNull();
  });

  it("prefers a thread whose root message mentions the person", () => {
    const messages = [
      msg(100, "General update about offboarding process"),
      msg(200, "Discussion about John Smith — please review tasks", "200"),
      msg(201, "Thanks, will look", "200"),
      msg(300, "John Smith also flagged in another channel"),
    ];
    const match = findOffboardingSlackThreadForUser(messages, {
      matchedDisplayName: "John Smith",
      csvName: null,
      csvEmail: null,
    });
    expect(match?.threadTs).toBe("200");
    expect(match?.matchCount).toBe(1);
    expect(match?.previewText).toContain("John Smith");
  });

  it("matches on email when present in thread text", () => {
    const messages = [
      msg(400, "Please review flagged worker jane.doe@example.com", "400"),
      msg(401, "Acknowledged", "400"),
    ];
    const match = findOffboardingSlackThreadForUser(messages, {
      matchedDisplayName: null,
      csvName: null,
      csvEmail: "jane.doe@example.com",
    });
    expect(match?.threadTs).toBe("400");
  });

  it("matches when the name appears only in an uploaded file title in a reply", () => {
    const messages = [
      msg(1780768040, ""),
      msg(
        1780776456,
        "Here's the combined report for review",
        "1780768040.380589",
      ),
    ];
    messages[1] = {
      ...messages[1]!,
      text: [
        messages[1]!.text,
        "Offboarding combined reports — Toby Belfield.pdf",
      ].join("\n"),
    };

    const match = findOffboardingSlackThreadForUser(messages, {
      matchedDisplayName: "Toby Belfield",
      csvName: null,
      csvEmail: "toby.belfield@gmail.com",
    });
    expect(match?.threadTs).toBe("1780768040.380589");
  });
});
