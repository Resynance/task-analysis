import { describe, expect, it } from "vitest";
import type { OffboardingSlackChannelMessage } from "@/lib/offboarding-review-slack-messages";
import {
  isOffboardingWorkerReviewThread,
  filterOffboardingWorkerReviewThreads,
} from "@/lib/offboarding-review-slack-worker-thread";

function msg(
  tsRaw: string,
  text: string,
  threadTs: string | null = tsRaw,
): OffboardingSlackChannelMessage {
  return {
    id: Number.parseFloat(tsRaw),
    ts: Number.parseFloat(tsRaw),
    tsRaw,
    userId: "U1",
    text,
    threadTs,
    parentId: threadTs && threadTs !== tsRaw ? 1 : null,
    reactions: [],
  };
}

describe("offboarding-review-slack-worker-thread", () => {
  it("includes standard worker review posts", () => {
    expect(
      isOffboardingWorkerReviewThread([
        msg(
          "1.0",
          "Jane Doe - jane.doe@example.com\nOffboarding combined reports — Jane Doe.pdf",
        ),
      ]),
    ).toBe(true);
    expect(
      isOffboardingWorkerReviewThread([
        msg(
          "2.0",
          "Hey Naman, A member of my team raised a concern about one of the individuals participating in the project.",
        ),
      ]),
    ).toBe(true);
    expect(
      isOffboardingWorkerReviewThread([
        msg(
          "3.0",
          "Kelly - spacht1978@gmail.com. Flagged for ignoring feedback.",
        ),
      ]),
    ).toBe(true);
  });

  it("excludes org and process discussion threads", () => {
    expect(
      isOffboardingWorkerReviewThread([
        msg(
          "10.0",
          "Reaction legend: • :red_circle: - Offboard • :large_yellow_circle: - Warn",
        ),
      ]),
    ).toBe(false);
    expect(
      isOffboardingWorkerReviewThread([
        msg(
          "11.0",
          "<!channel> I wanted to propose making some changes to our flagging/tracking/offboarding practice.",
        ),
      ]),
    ).toBe(false);
    expect(
      isOffboardingWorkerReviewThread([
        msg(
          "12.0",
          "Hey guys created this channel to manage offboarding so we can formalise the process",
        ),
      ]),
    ).toBe(false);
    expect(
      isOffboardingWorkerReviewThread([
        msg(
          "13.0",
          "And check mark for action completed. Meaning warning/offboard/whatever",
        ),
      ]),
    ).toBe(false);
  });

  it("filters mixed thread roots", () => {
    const messages = [
      msg("1.0", "Jane Doe - jane.doe@example.com"),
      msg("2.0", "Reaction legend: • :red_circle: - Offboard"),
      msg("3.0", "<!channel> propose changes to our flagging practice"),
    ];
    const filtered = filterOffboardingWorkerReviewThreads(messages, [
      "1.0",
      "2.0",
      "3.0",
    ]);
    expect(filtered.workerReviewRootTs).toEqual(["1.0"]);
    expect(filtered.excludedOrgDiscussionCount).toBe(2);
  });
});
