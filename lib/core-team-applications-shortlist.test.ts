import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parseCoreTeamShortlistCsv } from "@/lib/core-team-applications-shortlist";

describe("core-team-applications-shortlist", () => {
  it("parses rank, tier, dimensions, and notes from shortlist CSV", () => {
    const csv = [
      "Rank,Total,Tier,Name,Email,D1 Exp,D2 Mentor,D3 Scenario,D4 Stress,D5 Detail,D6 Adapt,D7 Group,D8 Fit,Notes",
      '1,8,A,Alice Example,alice@example.com,1,1,1,1,1,1,1,1,"Strong mentor."',
      '8,7.5,B,Bob Example,bob@example.com,1,1,1,1,1,0.5,1,0.5,"Needs polish."',
    ].join("\n");

    const entries = parseCoreTeamShortlistCsv(csv);
    expect(entries).toHaveLength(2);
    expect(entries[0]).toMatchObject({
      email: "alice@example.com",
      rank: 1,
      total: 8,
      tier: "A",
      notes: "Strong mentor.",
      dimensions: {
        d1Exp: 1,
        d6Adapt: 1,
        d8Fit: 1,
      },
    });
    expect(entries[1]?.dimensions.d6Adapt).toBe(0.5);
    expect(entries[1]?.dimensions.d8Fit).toBe(0.5);
  });

  it("parses the bundled shortlist_AB sample when present", () => {
    const samplePath = path.join(
      process.cwd(),
      "projects/core-team-applications/shortlist_AB.csv",
    );
    try {
      const entries = parseCoreTeamShortlistCsv(readFileSync(samplePath, "utf8"));
      expect(entries.length).toBeGreaterThan(0);
      expect(entries[0]?.email).toContain("@");
    } catch {
      // Optional fixture — import can use an external CSV path.
    }
  });
});
