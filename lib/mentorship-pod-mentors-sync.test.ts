import { describe, expect, it } from "vitest";
import { parsePodMentorsCsv } from "@/lib/mentorship-pod-mentors-sync";

describe("mentorship-pod-mentors-sync", () => {
  it("parses pod mentors csv", () => {
    const rows = parsePodMentorsCsv(`Name,Email,Pod
Jake Edwards,jake@fleet.so,5
Joe Reeves,iamjoereeves@gmail.com,5`);
    expect(rows).toHaveLength(2);
    expect(rows[0]?.email).toBe("jake@fleet.so");
    expect(rows[0]?.podNumber).toBe(5);
    expect(rows[1]?.name).toBe("Joe Reeves");
  });
});
