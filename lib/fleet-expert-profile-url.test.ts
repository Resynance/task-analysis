import { describe, expect, it } from "vitest";
import {
  fleetDashboardTaskUrl,
  fleetExpertProfileUrlFromUserId,
  parseFleetExpertProfileUrl,
} from "@/lib/fleet-expert-profile-url";

const USER_ID = "c0b33fd1-7a38-4fe6-9b1e-8279dc63f4da";
const TASK_ID = "744aa53f-218b-49cc-96d9-9471e415794f";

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

describe("fleetDashboardTaskUrl", () => {
  it("builds canonical task dashboard URL", () => {
    expect(fleetDashboardTaskUrl(TASK_ID)).toBe(
      `https://fleetai.com/dashboard/data/tasks/${TASK_ID}`,
    );
  });

  it("encodes task keys with special characters", () => {
    const taskKey = "task_qz8jqb9swugd_n_1779815770041_jsedy6898";
    expect(fleetDashboardTaskUrl(taskKey)).toBe(
      `https://fleetai.com/dashboard/data/tasks/${taskKey}`,
    );
  });
});
