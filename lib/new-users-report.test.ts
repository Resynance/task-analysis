import { describe, expect, it } from "vitest";

import {
  daysSinceJoin,
  isExcludedNewUsersEmail,
  isJoinedWithinDays,
  NEW_USERS_MAX_JOIN_DAYS,
  newUsersProjectFilterToTaskKey,
  resolveNewUsersProjectFilter,
} from "@/lib/new-users-report-types";

describe("isJoinedWithinDays", () => {
  const now = new Date("2026-05-16T12:00:00.000Z");

  it("includes joins within the window", () => {
    expect(isJoinedWithinDays("2026-05-10T00:00:00.000Z", now, 14)).toBe(true);
  });

  it("excludes joins at or beyond the window", () => {
    expect(isJoinedWithinDays("2026-05-01T00:00:00.000Z", now, 14)).toBe(false);
  });

  it("excludes future joins", () => {
    expect(isJoinedWithinDays("2026-06-01T00:00:00.000Z", now, 14)).toBe(false);
  });

  it("excludes missing join dates", () => {
    expect(isJoinedWithinDays(null, now, 14)).toBe(false);
  });
});

describe("daysSinceJoin", () => {
  it("returns whole days since join", () => {
    const now = new Date("2026-05-16T12:00:00.000Z");
    expect(daysSinceJoin("2026-05-14T12:00:00.000Z", now)).toBe(2);
  });
});

describe("NEW_USERS_MAX_JOIN_DAYS", () => {
  it("defaults to 14", () => {
    expect(NEW_USERS_MAX_JOIN_DAYS).toBe(14);
  });
});

describe("newUsersProjectFilterToTaskKey", () => {
  it("maps unassigned query value to task key", () => {
    expect(newUsersProjectFilterToTaskKey("_unassigned")).toBe("unassigned");
    expect(newUsersProjectFilterToTaskKey("tryouts")).toBe("tryouts");
    expect(newUsersProjectFilterToTaskKey("all")).toBeNull();
  });
});

describe("resolveNewUsersProjectFilter", () => {
  it("falls back to all when project has no tasks in cohort", () => {
    expect(
      resolveNewUsersProjectFilter("missing", [
        { value: "tryouts", label: "tryouts", count: 3 },
      ]),
    ).toBe("all");
  });

  it("keeps valid project filter", () => {
    expect(
      resolveNewUsersProjectFilter("tryouts", [
        { value: "tryouts", label: "tryouts", count: 3 },
      ]),
    ).toBe("tryouts");
  });
});

describe("isExcludedNewUsersEmail", () => {
  it("excludes fleet.so addresses", () => {
    expect(isExcludedNewUsersEmail("andrew.s@fleet.so")).toBe(true);
    expect(isExcludedNewUsersEmail("ANDREW.S+test@fleet.so")).toBe(true);
  });

  it("keeps external addresses", () => {
    expect(isExcludedNewUsersEmail("writer@gmail.com")).toBe(false);
  });
});
