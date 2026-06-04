import { describe, expect, it } from "vitest";
import {
  fleetExpertProfileUrlFromUserId,
  parseFleetExpertProfileUrl,
} from "@/lib/fleet-expert-profile-url";

const USER_ID = "c0b33fd1-7a38-4fe6-9b1e-8279dc63f4da";

describe("parseFleetExpertProfileUrl", () => {
  it("parses fleetai.com expert profile URLs", () => {
    const parsed = parseFleetExpertProfileUrl(
      `https://fleetai.com/dashboard/data/experts/${USER_ID}`,
    );
    expect(parsed?.userId).toBe(USER_ID);
    expect(parsed?.normalizedUrl).toBe(
      `https://fleetai.com/dashboard/data/experts/${USER_ID}`,
    );
  });

  it("parses www.fleetai.com URLs", () => {
    const parsed = parseFleetExpertProfileUrl(
      `https://www.fleetai.com/dashboard/data/experts/${USER_ID}?tab=activity`,
    );
    expect(parsed?.userId).toBe(USER_ID);
  });

  it("parses path-only input", () => {
    const parsed = parseFleetExpertProfileUrl(
      `/dashboard/data/experts/${USER_ID}`,
    );
    expect(parsed?.userId).toBe(USER_ID);
  });

  it("parses bare UUID", () => {
    const parsed = parseFleetExpertProfileUrl(USER_ID);
    expect(parsed?.userId).toBe(USER_ID);
  });

  it("rejects unrelated URLs", () => {
    expect(parseFleetExpertProfileUrl("https://fleetai.com/work/tasks")).toBeNull();
    expect(parseFleetExpertProfileUrl("not-a-url")).toBeNull();
  });
});

describe("fleetExpertProfileUrlFromUserId", () => {
  it("builds canonical profile URL", () => {
    expect(fleetExpertProfileUrlFromUserId(USER_ID)).toBe(
      `https://fleetai.com/dashboard/data/experts/${USER_ID}`,
    );
  });
});
