import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { defaultOffboardingReviewSlackSqlitePath } from "@/lib/offboarding-review-slackdump";
import { defaultOpenclawIssueTrackerSqlitePath } from "@/lib/openclaw-issue-tracker-slackdump";
import { defaultWriterQualityAnalysisSqlitePath } from "@/lib/writer-quality-analysis-slackdump";
import { defaultWeeklySlackSummarySqlitePath } from "@/lib/weekly-slack-summary-slackdump";

function normalizeArchivePath(filePath: string): string {
  return path.resolve(filePath);
}

/** Every slackdump sqlite archive under the repo (deduped, stable order). */
export function discoverProjectSlackArchiveSqlitePaths(
  projectRoot?: string,
  options?: { excludePaths?: Iterable<string> },
): string[] {
  const root = projectRoot ?? process.cwd();
  const excluded = new Set(
    [...(options?.excludePaths ?? [])].map((filePath) =>
      normalizeArchivePath(filePath),
    ),
  );
  const found = new Set<string>();

  const candidates = [
    defaultWeeklySlackSummarySqlitePath(root),
    path.join(root, "mentorship", "slackdump-archive", "slackdump.sqlite"),
    defaultOffboardingReviewSlackSqlitePath(root),
    defaultOpenclawIssueTrackerSqlitePath(root),
    defaultWriterQualityAnalysisSqlitePath(root),
  ];

  const projectsDir = path.join(root, "projects");
  if (existsSync(projectsDir)) {
    for (const entry of readdirSync(projectsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      candidates.push(
        path.join(
          projectsDir,
          entry.name,
          "slackdump-archive",
          "slackdump.sqlite",
        ),
      );
    }
  }

  for (const candidate of candidates) {
    if (!candidate) continue;
    const resolved = normalizeArchivePath(candidate);
    if (existsSync(resolved) && !excluded.has(resolved)) {
      found.add(resolved);
    }
  }

  return [...found].sort((a, b) => a.localeCompare(b));
}
