import { describe, expect, it } from "vitest";
import {
  findWriterQualityFlagsForUser,
  writerQualityFlagsMatchUser,
  writerQualityLookupKeysForUser,
} from "@/lib/writer-quality-analysis-user";
import type { WriterQualityFlaggedWriter } from "@/lib/writer-quality-analysis-types";

function writer(partial: Partial<WriterQualityFlaggedWriter>): WriterQualityFlaggedWriter {
  return {
    key: "k",
    displayLabel: "Test",
    email: null,
    userId: null,
    userKey: null,
    encodedUserKey: null,
    matchedInUsersJson: true,
    flagCount: 1,
    latestFlagIso: null,
    slackMentions: [],
    flagEvents: [],
    tasksLast7Days: [],
    taskCountLast7Days: 0,
    ...partial,
  };
}

describe("writer-quality-analysis-user", () => {
  it("matches profile id: key to flagged writer resolved as id:", () => {
    const flagged = writer({
      userKey: "id:abc-123",
      userId: "abc-123",
      email: "a@example.com",
    });
    const keys = writerQualityLookupKeysForUser(
      { kind: "id", value: "abc-123" },
      { contactEmail: "a@example.com" },
    );
    expect(writerQualityFlagsMatchUser(flagged, keys)).toBe(true);
  });

  it("matches email profile when flag only has email key", () => {
    const flagged = writer({
      userKey: "email:bob@example.com",
      email: "bob@example.com",
    });
    const matches = findWriterQualityFlagsForUser(
      [flagged],
      { kind: "email", value: "bob@example.com" },
    );
    expect(matches).toHaveLength(1);
  });

  it("matches id profile via contact email on flag row", () => {
    const flagged = writer({
      userKey: "id:user-1",
      userId: "user-1",
      email: "writer@example.com",
    });
    const matches = findWriterQualityFlagsForUser(
      [flagged],
      { kind: "id", value: "user-1" },
      { contactEmail: "writer@example.com" },
    );
    expect(matches).toHaveLength(1);
  });
});
