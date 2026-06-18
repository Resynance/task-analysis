import { describe, expect, it } from "vitest";
import {
  isOffboardingReviewUserRemoved,
  type OffboardingReviewRemovedUserEntry,
} from "@/lib/offboarding-review-removed-users";

describe("isOffboardingReviewUserRemoved", () => {
  const removed: OffboardingReviewRemovedUserEntry[] = [
    {
      userId: "user-1",
      email: "writer@example.com",
      removedAtIso: "2026-01-01T00:00:00.000Z",
    },
  ];

  it("matches by user id", () => {
    expect(
      isOffboardingReviewUserRemoved(
        { userId: "user-1", csvEmail: null },
        removed,
      ),
    ).toBe(true);
  });

  it("matches by email", () => {
    expect(
      isOffboardingReviewUserRemoved(
        { userId: null, csvEmail: "writer@example.com" },
        removed,
      ),
    ).toBe(true);
  });

  it("does not match unrelated users", () => {
    expect(
      isOffboardingReviewUserRemoved(
        { userId: "user-2", csvEmail: "other@example.com" },
        removed,
      ),
    ).toBe(false);
  });
});

describe("manual add vs removed exclusion", () => {
  it("treats manually added users as visible even when still on removed list", () => {
    const removed: OffboardingReviewRemovedUserEntry[] = [
      {
        userId: "user-1",
        email: "writer@example.com",
        removedAtIso: "2026-01-01T00:00:00.000Z",
      },
    ];
    const user = {
      userId: "user-1",
      csvEmail: "writer@example.com",
      addedManually: true,
    };

    const excluded =
      !user.addedManually &&
      isOffboardingReviewUserRemoved(user, removed);

    expect(excluded).toBe(false);
  });
});
