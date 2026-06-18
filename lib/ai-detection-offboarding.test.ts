import { describe, expect, it } from "vitest";
import {
  isAiDetectionAuthorOnOffboardingDashboard,
  relevantTaskIdsFromAiDetectionRows,
} from "@/lib/ai-detection-offboarding-client";
import type { AiDetectionTaskRow } from "@/lib/ai-detection-types";

function row(partial: Partial<AiDetectionTaskRow> & Pick<AiDetectionTaskRow, "promptId">): AiDetectionTaskRow {
  return {
    sourceKey: partial.promptId,
    authorKey: "id:user-1",
    authorLabel: "User One",
    authorUserId: "user-1",
    authorEmail: "user@example.com",
    matchedInUsersJson: true,
    projectKey: "finance_long_horizon",
    envKey: "quickbooks",
    envLabel: "Quickbooks",
    promptPreview: "prompt",
    sourceCreatedIso: null,
    lifecycleStatus: "production",
    llm: null,
    ...partial,
  };
}

describe("ai-detection-offboarding", () => {
  it("detects dashboard presence by user id or email", () => {
    const presence = {
      userIds: ["user-1"],
      emails: ["other@example.com"],
    };
    expect(
      isAiDetectionAuthorOnOffboardingDashboard({
        authorUserId: "user-1",
        authorEmail: null,
        presence,
      }),
    ).toBe(true);
    expect(
      isAiDetectionAuthorOnOffboardingDashboard({
        authorUserId: "user-2",
        authorEmail: "other@example.com",
        presence,
      }),
    ).toBe(true);
    expect(
      isAiDetectionAuthorOnOffboardingDashboard({
        authorUserId: "user-2",
        authorEmail: "missing@example.com",
        presence,
      }),
    ).toBe(false);
  });

  it("collects relevant task ids from scoped rows", () => {
    expect(
      relevantTaskIdsFromAiDetectionRows([
        row({ promptId: "p1", sourceKey: "task-1" }),
        row({ promptId: "p2", sourceKey: null }),
      ]),
    ).toEqual(["task-1", "p2"]);
  });
});
