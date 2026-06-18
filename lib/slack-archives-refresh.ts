import { execFile } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { fetchCoreTeamApplicationsSlackArchive } from "@/lib/core-team-applications-slackdump";
import { fetchOffboardingReviewSlackArchive } from "@/lib/offboarding-review-slackdump";
import { fetchOpenclawIssueTrackerArchive } from "@/lib/openclaw-issue-tracker-slackdump";
import { fetchWriterQualityAlertsArchive } from "@/lib/writer-quality-analysis-slackdump";
import { fetchWeeklySlackSummaryArchive } from "@/lib/weekly-slack-summary-slackdump";

const execFileAsync = promisify(execFile);

export type SlackArchiveRefreshTaskId =
  | "weekly-slack-summary"
  | "offboarding-review"
  | "core-team-applications"
  | "writer-quality-analysis"
  | "openclaw-issue-tracker"
  | "mentorship";

export type SlackArchiveRefreshTask = {
  id: SlackArchiveRefreshTaskId;
  label: string;
  run: (options: {
    onProgress?: (message: string) => void;
  }) => Promise<{ sqlitePath?: string; detail?: string }>;
};

export type SlackArchiveRefreshTaskResult = {
  id: SlackArchiveRefreshTaskId;
  label: string;
  ok: boolean;
  durationMs: number;
  sqlitePath?: string;
  detail?: string;
  error?: string;
};

export type SlackArchiveRefreshSummary = {
  startedAtIso: string;
  finishedAtIso: string;
  results: SlackArchiveRefreshTaskResult[];
  successCount: number;
  failureCount: number;
};

function withProgress(
  label: string,
  onProgress?: (message: string) => void,
): (message: string) => void {
  return (message) => onProgress?.(`[${label}] ${message}`);
}

async function runMentorshipArchiveRefresh(options?: {
  onProgress?: (message: string) => void;
}): Promise<{ sqlitePath?: string; detail?: string }> {
  const { stdout, stderr } = await execFileAsync(
    "npm",
    ["run", "mentorship:slack-members", "--", "--fetch", "--dry-run"],
    {
      cwd: process.cwd(),
      env: process.env,
      maxBuffer: 64 * 1024 * 1024,
    },
  );

  const combined = `${stdout}\n${stderr}`.trim();
  if (combined) {
    for (const line of combined.split("\n")) {
      options?.onProgress?.(line);
    }
  }

  const sqlitePath = path.join(
    process.cwd(),
    "mentorship",
    "slackdump-archive",
    "slackdump.sqlite",
  );

  return {
    sqlitePath,
    detail: "Mentoring channels archived (CSV export skipped).",
  };
}

export const SLACK_ARCHIVE_REFRESH_TASKS: SlackArchiveRefreshTask[] = [
  {
    id: "weekly-slack-summary",
    label: "Weekly Slack Summary",
    run: async ({ onProgress }) => {
      const sqlitePath = await fetchWeeklySlackSummaryArchive({
        onProgress: withProgress("weekly-slack-summary", onProgress),
      });
      return { sqlitePath };
    },
  },
  {
    id: "offboarding-review",
    label: "Offboarding review",
    run: async ({ onProgress }) => {
      const result = await fetchOffboardingReviewSlackArchive({
        onProgress: withProgress("offboarding-review", onProgress),
      });
      return {
        sqlitePath: result.sqlitePath,
        detail: result.incremental ? "incremental resume" : "full archive",
      };
    },
  },
  {
    id: "core-team-applications",
    label: "Core team applications",
    run: async ({ onProgress }) => {
      const result = await fetchCoreTeamApplicationsSlackArchive({
        onProgress: withProgress("core-team-applications", onProgress),
      });
      return {
        sqlitePath: result.sqlitePath,
        detail: `${result.channelCount} channel${result.channelCount === 1 ? "" : "s"}`,
      };
    },
  },
  {
    id: "writer-quality-analysis",
    label: "Writer quality analysis",
    run: async ({ onProgress }) => {
      const sqlitePath = await fetchWriterQualityAlertsArchive({
        onProgress: withProgress("writer-quality-analysis", onProgress),
      });
      return { sqlitePath };
    },
  },
  {
    id: "openclaw-issue-tracker",
    label: "OpenClaw issue tracker",
    run: async ({ onProgress }) => {
      const result = await fetchOpenclawIssueTrackerArchive({
        onProgress: withProgress("openclaw-issue-tracker", onProgress),
      });
      return {
        sqlitePath: result.sqlitePath,
        detail: result.incremental ? "incremental resume" : "full archive",
      };
    },
  },
  {
    id: "mentorship",
    label: "Mentorship channels",
    run: runMentorshipArchiveRefresh,
  },
];

export function resolveSlackArchiveRefreshTasks(
  taskIds?: SlackArchiveRefreshTaskId[],
): SlackArchiveRefreshTask[] {
  if (!taskIds?.length) return [...SLACK_ARCHIVE_REFRESH_TASKS];
  const wanted = new Set(taskIds);
  const selected = SLACK_ARCHIVE_REFRESH_TASKS.filter((task) => wanted.has(task.id));
  if (selected.length === 0) {
    throw new Error(
      `No matching slack archive refresh tasks. Valid ids: ${SLACK_ARCHIVE_REFRESH_TASKS.map((task) => task.id).join(", ")}`,
    );
  }
  return selected;
}

export async function runSlackArchiveRefreshes(input?: {
  taskIds?: SlackArchiveRefreshTaskId[];
  onProgress?: (message: string) => void;
}): Promise<SlackArchiveRefreshSummary> {
  const startedAtIso = new Date().toISOString();
  const tasks = resolveSlackArchiveRefreshTasks(input?.taskIds);
  const results: SlackArchiveRefreshTaskResult[] = [];

  for (const task of tasks) {
    const startedMs = Date.now();
    input?.onProgress?.(`Starting ${task.label}…`);
    try {
      const outcome = await task.run({ onProgress: input?.onProgress });
      results.push({
        id: task.id,
        label: task.label,
        ok: true,
        durationMs: Date.now() - startedMs,
        sqlitePath: outcome.sqlitePath,
        detail: outcome.detail,
      });
      input?.onProgress?.(`Finished ${task.label}.`);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      results.push({
        id: task.id,
        label: task.label,
        ok: false,
        durationMs: Date.now() - startedMs,
        error: message,
      });
      input?.onProgress?.(`Failed ${task.label}: ${message}`);
    }
  }

  const successCount = results.filter((result) => result.ok).length;
  return {
    startedAtIso,
    finishedAtIso: new Date().toISOString(),
    results,
    successCount,
    failureCount: results.length - successCount,
  };
}
