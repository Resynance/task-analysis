import { describe, expect, it } from "vitest";
import { discoverProjectSlackArchiveSqlitePaths } from "@/lib/slack-archive-discovery";

describe("slack-archive-discovery", () => {
  it("discovers known slackdump archives without duplicates", () => {
    const paths = discoverProjectSlackArchiveSqlitePaths(process.cwd());
    expect(paths.length).toBeGreaterThan(0);
    expect(new Set(paths).size).toBe(paths.length);
    expect(
      paths.some((filePath) =>
        filePath.endsWith("projects/core-team-applications/slackdump-archive/slackdump.sqlite"),
      ),
    ).toBe(true);
  });

  it("excludes the primary archive path when requested", () => {
    const primary =
      `${process.cwd()}/projects/core-team-applications/slackdump-archive/slackdump.sqlite`;
    const paths = discoverProjectSlackArchiveSqlitePaths(process.cwd(), {
      excludePaths: [primary],
    });
    expect(paths).not.toContain(primary);
  });
});
