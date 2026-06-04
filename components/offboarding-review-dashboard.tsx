"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  downloadOffboardingAuthenticityPdf,
  isOffboardingAuthenticityPdfInput,
  type OffboardingAuthenticityPdfInput,
} from "@/lib/offboarding-review-authenticity-pdf-render";
import { downloadUserTaskAuthenticityPdf } from "@/lib/user-task-authenticity-pdf";
import type { UserTaskAuthenticityPdfInput } from "@/lib/user-task-authenticity-pdf";
import { downloadOffboardingSimilarityPdf } from "@/lib/offboarding-review-similarity-pdf";
import type { OffboardingSimilarityPdfInput } from "@/lib/offboarding-review-similarity-pdf";
import {
  downloadOffboardingQaFeedbackConflictsPdf,
  type OffboardingQaFeedbackConflictsPdfInput,
} from "@/lib/offboarding-qa-feedback-conflicts-pdf";
import { offboardingQaFeedbackConflictsSnapshotFromAnalysis } from "@/lib/offboarding-qa-feedback-conflicts-snapshot";
import type { QaFeedbackConflictsAnalysisResponse } from "@/lib/offboarding-qa-feedback-conflicts-types";
import { downloadOffboardingCombinedReportsPdf } from "@/lib/offboarding-review-reports-combined-pdf";
import { downloadOffboardingTemplatingPdf } from "@/lib/offboarding-review-templating-pdf";
import type { OffboardingTemplatingPdfInput } from "@/lib/offboarding-review-templating-pdf";
import { OffboardingReviewAddUser } from "@/components/offboarding-review-add-user";
import { OffboardingReviewEditNotesModal } from "@/components/offboarding-review-edit-notes-modal";
import { OffboardingReviewNotesPreview } from "@/components/offboarding-review-notes-preview";
import { OffboardingReviewBulkIngestMissingTasks } from "@/components/offboarding-review-bulk-ingest-missing-tasks";
import { OffboardingReviewScaledTableShell } from "@/components/offboarding-review-scaled-table-shell";
import { OffboardingReviewSlackControls } from "@/components/offboarding-review-slack-controls";
import { OffboardingReviewStatusSelect } from "@/components/offboarding-review-status-select";
import { OffboardingReviewUserActions } from "@/components/offboarding-review-user-actions";
import { OFFBOARDING_FLEET_COOKIE_STORAGE_KEY } from "@/lib/offboarding-review-fleet-cookie";
import { parseOffboardingFetchJson } from "@/lib/offboarding-review-fetch";
import {
  offboardingReviewActivePath,
  offboardingReviewBootPath,
  offboardingReviewClearedPath,
  offboardingReviewOtherVariantPath,
} from "@/lib/offboarding-review-dashboard-paths";
import {
  formatFirstDraftAhtBucketLine,
  overallFirstDraftAhtSeconds,
} from "@/lib/fleet-expert-first-draft-aht";
import {
  filterOffboardingReviewUsers,
  formatAvgCreationTimePerTask,
  offboardingPersonDedupeKey,
  offboardingPrimaryAuthenticitySnapshot,
  type OffboardingReviewDashboardVariant,
  type OffboardingReviewExpertTaskStatsSnapshot,
  type OffboardingReviewPerson,
  type OffboardingReviewQaFeedbackConflictsSnapshot,
  type OffboardingReviewResultSnapshot,
  type OffboardingReviewSlackThreadSnapshot,
} from "@/lib/offboarding-review-shared";
import type { OffboardingReviewSlackArchiveStatus } from "@/lib/offboarding-review-slackdump";
import {
  formatOffboardingThreadCreatedLabel,
  isOffboardingActionReady24h,
  OFFBOARDING_ACTION_READY_HOURS_AFTER_THREAD,
} from "@/lib/offboarding-review-thread-action";
import {
  countOffboardingReviewUsersByDashboardStatus,
  filterOffboardingReviewUsersByDashboardStatus,
  isOffboardingRecheckUpcoming,
  offboardingReviewDashboardHasStatusFilter,
  offboardingReviewStatusesForDashboardMode,
  offboardingReviewWorkflowStatusLabel,
  sortOffboardingReviewUsersForDashboard,
  userBelongsOnOffboardingDashboard,
  type OffboardingReviewDashboardCounts,
  type OffboardingReviewDashboardMode,
  type OffboardingReviewDashboardSort,
  type OffboardingReviewDashboardStatusFilter,
  type OffboardingReviewWorkflowStatus,
} from "@/lib/offboarding-review-workflow-status";

const DASHBOARD_SORT_OPTIONS: Array<{
  value: OffboardingReviewDashboardSort;
  label: string;
}> = [
  { value: "recheck", label: "Recheck due first" },
  { value: "last_task_created_desc", label: "Last task created (newest)" },
  { value: "last_task_created_asc", label: "Last task created (oldest)" },
];

type Props = {
  initialUsers: OffboardingReviewPerson[];
  initialSlackArchiveStatus: OffboardingReviewSlackArchiveStatus;
  dashboardMode: OffboardingReviewDashboardMode;
  dashboardVariant?: OffboardingReviewDashboardVariant;
  allExistingUserIds: string[];
  dashboardCounts: OffboardingReviewDashboardCounts;
};

function dateLabel(iso: string | null): string {
  if (!iso) return "Not run";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function lastTaskCreatedLabel(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function authenticityText(snapshot: OffboardingReviewResultSnapshot): string {
  const a = offboardingPrimaryAuthenticitySnapshot(snapshot);
  if (a.status === "not_run") return "Not run";
  if (a.status === "failed") return `Failed${a.error ? `: ${a.error}` : ""}`;
  return `${a.highRiskCount}/${a.taskCount} high-risk (max ${a.maxAiScore ?? "-"})`;
}

function authenticityRunLabel(snapshot: OffboardingReviewResultSnapshot): string {
  const status = offboardingPrimaryAuthenticitySnapshot(snapshot).status;
  return status === "not_run" ? "Run authenticity report" : "Re-run authenticity report";
}

function similarityText(snapshot: OffboardingReviewResultSnapshot): string {
  const s = snapshot.similarity;
  if (s.status === "not_run") return "Not run";
  if (s.status === "failed") return `Failed${s.error ? `: ${s.error}` : ""}`;
  return `${s.pairCount} pairs (max overlap ${s.maxOverlapPercent ?? "-"}%)`;
}

function templatingText(snapshot: OffboardingReviewResultSnapshot): string {
  const t = snapshot.templating;
  if (t.status === "not_run") return "Not run";
  if (t.status === "failed") return `Failed${t.error ? `: ${t.error}` : ""}`;
  if (t.taskCount === 0) return "No tasks";
  return `${t.suspectedTaskCount}/${t.taskCount} suspected (max group ${t.maxTemplateGroupSize ?? "-"}, overlap ${t.maxPairwiseOverlapPercent ?? "-"}%)`;
}

function authenticityRunLabelFromStatus(
  status: OffboardingReviewResultSnapshot["authenticity"]["status"],
): string {
  return status === "not_run" ? "Run authenticity report" : "Re-run authenticity report";
}

function slackThreadText(
  snapshot: OffboardingReviewSlackThreadSnapshot,
  actionReady24h: boolean,
): string {
  if (snapshot.status === "not_run") return "Not searched";
  if (snapshot.status === "failed") {
    return `Failed${snapshot.error ? `: ${snapshot.error}` : ""}`;
  }
  if (snapshot.status === "not_found") return "No thread found";
  if (actionReady24h) return "Action ready (24h+ since thread)";
  const createdLabel = formatOffboardingThreadCreatedLabel(snapshot.threadCreatedAtIso);
  if (createdLabel) return `${snapshot.previewText ?? "Thread found"} · created ${createdLabel}`;
  return snapshot.previewText ?? "Thread found";
}

type EnrichedOffboardingReviewUser = OffboardingReviewPerson & {
  actionReady24h: boolean;
};

function enrichUserWithActionFlag(
  user: OffboardingReviewPerson,
): EnrichedOffboardingReviewUser {
  return {
    ...user,
    actionReady24h: isOffboardingActionReady24h({
      slackThread: user.results.slackThread,
      workflowStatus: user.workflowStatus,
    }),
  };
}

function slackThreadSnapshotKey(user: OffboardingReviewPerson): string {
  return user.userId ?? user.csvEmail ?? user.csvName ?? "unknown";
}

type StatusUpdate = {
  workflowStatus: OffboardingReviewWorkflowStatus;
  monitoringStartedAtIso: string | null;
  recheckAtIso: string | null;
};

function firstDraftAhtSummary(
  stats: OffboardingReviewExpertTaskStatsSnapshot,
): string {
  const overall =
    overallFirstDraftAhtSeconds(stats.firstDraftAhtByEnvironment) ??
    stats.avgCreationTimeSeconds;
  return formatAvgCreationTimePerTask(overall);
}

function firstDraftAhtEnvironmentLines(
  stats: OffboardingReviewExpertTaskStatsSnapshot,
): string[] {
  return stats.firstDraftAhtByEnvironment.map((bucket) =>
    formatFirstDraftAhtBucketLine(bucket, formatAvgCreationTimePerTask),
  );
}

function providedFeedbackText(user: OffboardingReviewPerson): string {
  const snapshot = user.providedFeedback;
  if (!snapshot) return "Not fetched";
  const parts = [`${snapshot.feedbackCount} row${snapshot.feedbackCount === 1 ? "" : "s"}`];
  if (snapshot.missingCount > 0) {
    parts.push(`${snapshot.missingCount} not in library`);
  } else if (snapshot.ingestedCount > 0) {
    parts.push(`${snapshot.ingestedCount} ingested`);
  }
  parts.push(`${snapshot.approvedCount} approved · ${snapshot.rejectedCount} rejected`);
  return parts.join(" · ");
}

function qaFeedbackConflictsText(
  snapshot: OffboardingReviewQaFeedbackConflictsSnapshot,
): string {
  if (snapshot.status === "not_run") return "Not run";
  if (snapshot.status === "failed") {
    return `Failed${snapshot.error ? `: ${snapshot.error}` : ""}`;
  }
  if (snapshot.caseCount === 0) return "No later-review cases found";
  return `${snapshot.issueCount}/${snapshot.caseCount} gaps or conflicts`;
}

function emptyDashboardMessage(mode: OffboardingReviewDashboardMode): string {
  if (mode === "boot") {
    return "No boot users yet. Mark a user as Boot on the active review dashboard to move them here.";
  }
  if (mode === "cleared") {
    return "No cleared users yet. Mark a user as Cleared on the active review dashboard to move them here.";
  }
  return "No offboarding users loaded yet.";
}

export function OffboardingReviewDashboard({
  initialUsers,
  initialSlackArchiveStatus,
  dashboardMode,
  dashboardVariant = "task_writers",
  allExistingUserIds,
  dashboardCounts,
}: Props) {
  const router = useRouter();
  const isTaskWriters = dashboardVariant === "task_writers";
  const activePath = offboardingReviewActivePath(dashboardVariant);
  const bootPath = offboardingReviewBootPath(dashboardVariant);
  const clearedPath = offboardingReviewClearedPath(dashboardVariant);
  const otherVariantPath = offboardingReviewOtherVariantPath(dashboardVariant);
  const otherVariantLabel =
    dashboardVariant === "qa_feedback" ? "Task writers" : "QA feedback";

  const [users, setUsers] = useState(initialUsers);

  useEffect(() => {
    setUsers(initialUsers);
  }, [initialUsers]);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] =
    useState<OffboardingReviewDashboardStatusFilter>("all");
  const [sortMode, setSortMode] = useState<OffboardingReviewDashboardSort>("recheck");
  const [runningUserIds, setRunningUserIds] = useState<Record<string, boolean>>({});
  const [slackSearchUserIds, setSlackSearchUserIds] = useState<Record<string, boolean>>({});
  const [slackArchiveReady, setSlackArchiveReady] = useState(initialSlackArchiveStatus.exists);
  const [slackFetchError, setSlackFetchError] = useState<string | null>(null);
  const [bulkSlackSearchPending, setBulkSlackSearchPending] = useState(false);
  const [bulkAuthenticityPending, setBulkAuthenticityPending] = useState(false);
  const [bulkAuthenticityProgress, setBulkAuthenticityProgress] = useState<{
    current: number;
    total: number;
    userName?: string;
  } | null>(null);
  const [bulkAuthenticityError, setBulkAuthenticityError] = useState<string | null>(null);
  const [templatingUserIds, setTemplatingUserIds] = useState<Record<string, boolean>>({});
  const [templatingPdfLoadingUserIds, setTemplatingPdfLoadingUserIds] = useState<
    Record<string, boolean>
  >({});
  const [similarityPdfLoadingUserIds, setSimilarityPdfLoadingUserIds] = useState<
    Record<string, boolean>
  >({});
  const [combinedReportsLoadingUserIds, setCombinedReportsLoadingUserIds] = useState<
    Record<string, boolean>
  >({});
  const [pdfLoadingUserIds, setPdfLoadingUserIds] = useState<Record<string, boolean>>({});
  const [conflictsPdfLoadingUserIds, setConflictsPdfLoadingUserIds] = useState<
    Record<string, boolean>
  >({});
  const [runningConflictsUserIds, setRunningConflictsUserIds] = useState<
    Record<string, boolean>
  >({});
  const [runningAuthenticityUserIds, setRunningAuthenticityUserIds] = useState<
    Record<string, boolean>
  >({});
  const [generateAllReportsLoadingUserIds, setGenerateAllReportsLoadingUserIds] =
    useState<Record<string, boolean>>({});
  const [errorByUserId, setErrorByUserId] = useState<Record<string, string>>({});
  const [notesEditUser, setNotesEditUser] = useState<OffboardingReviewPerson | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const usersRef = useRef(users);
  usersRef.current = users;
  const runningAuthenticityUserIdsRef = useRef(runningAuthenticityUserIds);
  runningAuthenticityUserIdsRef.current = runningAuthenticityUserIds;

  const statusFilterOptions = useMemo(
    () => offboardingReviewStatusesForDashboardMode(dashboardMode),
    [dashboardMode],
  );
  const showStatusFilter = offboardingReviewDashboardHasStatusFilter(dashboardMode);
  const enrichedUsers = useMemo(
    () =>
      users
        .filter((user) => userBelongsOnOffboardingDashboard(user, dashboardMode))
        .map(enrichUserWithActionFlag),
    [users, dashboardMode],
  );

  const statusCounts = useMemo(
    () => countOffboardingReviewUsersByDashboardStatus(enrichedUsers, statusFilterOptions),
    [enrichedUsers, statusFilterOptions],
  );

  const visibleUsers = useMemo((): EnrichedOffboardingReviewUser[] => {
    const byStatus = filterOffboardingReviewUsersByDashboardStatus(
      enrichedUsers,
      statusFilter,
    );
    const filtered = filterOffboardingReviewUsers(
      byStatus,
      searchQuery,
    ) as EnrichedOffboardingReviewUser[];
    return sortOffboardingReviewUsersForDashboard(filtered, sortMode);
  }, [enrichedUsers, searchQuery, sortMode, statusFilter]);

  const existingUserIds = allExistingUserIds;

  const usersNeedingAuthenticityReport = useMemo(
    () =>
      users.filter(
        (user) =>
          user.userId &&
          offboardingPrimaryAuthenticitySnapshot(user.results).status === "not_run",
      ),
    [users],
  );

  const hasRunningAuthenticity = useMemo(
    () => Object.values(runningUserIds).some(Boolean),
    [runningUserIds],
  );

  function handleUserAdded(person: OffboardingReviewPerson): void {
    if (!userBelongsOnOffboardingDashboard(person, dashboardMode)) return;
    setUsers((prev) => {
      const key = offboardingPersonDedupeKey(person);
      if (prev.some((row) => offboardingPersonDedupeKey(row) === key)) {
        return prev.map((row) =>
          offboardingPersonDedupeKey(row) === key ? { ...row, ...person } : row,
        );
      }
      return [person, ...prev];
    });
  }

  function handleStatusChange(rowId: string, update: StatusUpdate): void {
    setUsers((prev) => {
      const nextStatus = update.workflowStatus;
      const belongsAfterUpdate = userBelongsOnOffboardingDashboard(
        { workflowStatus: nextStatus },
        dashboardMode,
      );
      if (!belongsAfterUpdate) {
        return prev.filter((row) => row.id !== rowId);
      }
      return prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              workflowStatus: update.workflowStatus,
              monitoringStartedAtIso: update.monitoringStartedAtIso,
              recheckAtIso: update.recheckAtIso,
            }
          : row,
      );
    });
  }

  function handleNotesSaved(rowId: string, notes: string | null): void {
    setUsers((prev) =>
      prev.map((row) => (row.id === rowId ? { ...row, notes } : row)),
    );
  }

  async function searchSlackThread(user: OffboardingReviewPerson): Promise<void> {
    setSlackSearchUserIds((prev) => ({ ...prev, [user.id]: true }));
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));
    try {
      const res = await fetch("/api/special-projects/offboarding-review/slack-thread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.userId,
          email: user.csvEmail,
          matchedDisplayName: user.matchedDisplayName,
          csvName: user.csvName,
          csvEmail: user.csvEmail,
        }),
      });
      const json = (await parseOffboardingFetchJson(res)) as {
        snapshot?: OffboardingReviewSlackThreadSnapshot;
        error?: string;
      };
      if (!res.ok || !json.snapshot) {
        throw new Error(json.error ?? `Request failed (${res.status})`);
      }
      setUsers((prev) =>
        prev.map((row) =>
          row.id === user.id
            ? {
                ...row,
                results: { ...row.results, slackThread: json.snapshot! },
              }
            : row,
        ),
      );
    } catch (error) {
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error ? error.message : "Failed to search Slack thread",
      }));
    } finally {
      setSlackSearchUserIds((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  async function searchAllSlackThreads(): Promise<void> {
    setBulkSlackSearchPending(true);
    setSlackFetchError(null);
    try {
      const res = await fetch("/api/special-projects/offboarding-review/slack-thread", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "all",
          users: users.map((user) => ({
            userId: user.userId,
            email: user.csvEmail,
            matchedDisplayName: user.matchedDisplayName,
            csvName: user.csvName,
            csvEmail: user.csvEmail,
          })),
        }),
      });
      const json = (await parseOffboardingFetchJson(res)) as {
        error?: string;
        snapshots?: Record<string, OffboardingReviewSlackThreadSnapshot>;
      };
      if (!res.ok) {
        throw new Error(json.error ?? `Request failed (${res.status})`);
      }
      if (json.snapshots) {
        setUsers((prev) =>
          prev.map((row) => {
            const snapshot = json.snapshots![slackThreadSnapshotKey(row)];
            if (!snapshot) return row;
            return {
              ...row,
              results: { ...row.results, slackThread: snapshot },
            };
          }),
        );
      } else {
        await Promise.all(
          users.map(async (user) => {
            const snapshot = await refreshUserResults(user);
            if (snapshot) {
              setUsers((prev) =>
                prev.map((row) => (row.id === user.id ? { ...row, results: snapshot } : row)),
              );
            }
          }),
        );
      }
    } catch (error) {
      setSlackFetchError(
        error instanceof Error ? error.message : "Failed to search Slack threads",
      );
    } finally {
      setBulkSlackSearchPending(false);
    }
  }

  async function refreshUserResults(
    user: OffboardingReviewPerson,
  ): Promise<OffboardingReviewResultSnapshot | null> {
    if (!user.userId) return null;
    const params = new URLSearchParams({ userId: user.userId });
    if (user.csvEmail) params.set("email", user.csvEmail);
    const res = await fetch(
      `/api/special-projects/offboarding-review/user-results?${params.toString()}`,
      { cache: "no-store" },
    );
    if (!res.ok) return null;
    const data = (await parseOffboardingFetchJson(res)) as { snapshot?: OffboardingReviewResultSnapshot };
    return data.snapshot ?? null;
  }

  async function runTemplatingCheck(user: OffboardingReviewPerson): Promise<void> {
    if (!user.userId) return;
    setTemplatingUserIds((prev) => ({ ...prev, [user.id]: true }));
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));
    try {
      const res = await fetch("/api/special-projects/offboarding-review/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.userId,
          email: user.csvEmail,
          mode: "templating",
        }),
      });
      const json = (await parseOffboardingFetchJson(res)) as {
        snapshot?: OffboardingReviewResultSnapshot;
        error?: string;
      };
      if (!res.ok || !json.snapshot) {
        throw new Error(json.error ?? `Request failed (${res.status})`);
      }
      setUsers((prev) =>
        prev.map((row) =>
          row.id === user.id ? { ...row, results: json.snapshot! } : row,
        ),
      );
    } catch (error) {
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error ? error.message : "Failed to run templating check",
      }));
    } finally {
      setTemplatingUserIds((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  async function runChecks(user: OffboardingReviewPerson): Promise<void> {
    if (!user.userId) return;
    setRunningUserIds((prev) => ({ ...prev, [user.id]: true }));
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));
    try {
      const res = await fetch("/api/special-projects/offboarding-review/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.userId,
          email: user.csvEmail,
          mode: "similarity",
        }),
      });
      const json = (await parseOffboardingFetchJson(res)) as {
        snapshot?: OffboardingReviewResultSnapshot;
        error?: string;
      };
      if (!res.ok || !json.snapshot) {
        throw new Error(json.error ?? `Request failed (${res.status})`);
      }
      setUsers((prev) =>
        prev.map((row) =>
          row.id === user.id ? { ...row, results: json.snapshot! } : row,
        ),
      );
    } catch (error) {
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error ? error.message : "Failed to run checks for this user",
      }));
    } finally {
      setRunningUserIds((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  const syncAuthenticityJobStatus = useCallback(async () => {
    const running = runningAuthenticityUserIdsRef.current;
    const activeUsers = usersRef.current.filter((u) => running[u.id] && u.userId);
    if (activeUsers.length === 0) return;
    await Promise.all(
      activeUsers.map(async (user) => {
        const params = new URLSearchParams({ userId: user.userId! });
        if (user.csvEmail) params.set("email", user.csvEmail);
        const res = await fetch(
          `/api/special-projects/offboarding-review/authenticity-report?${params.toString()}`,
          { method: "GET", cache: "no-store" },
        );
        if (!res.ok) return;
        const data = (await parseOffboardingFetchJson(res)) as {
          job: { status?: string; error?: string } | null;
        };
        const status = data.job?.status;
        if (status !== "running") {
          setRunningAuthenticityUserIds((prev) => {
            if (!prev[user.id]) return prev;
            const next = { ...prev };
            delete next[user.id];
            return next;
          });
          setRunningUserIds((prev) => ({ ...prev, [user.id]: false }));
          if (status === "failed" && data.job?.error) {
            setErrorByUserId((prev) => ({ ...prev, [user.id]: data.job!.error! }));
          }
          const snapshot = await refreshUserResults(user);
          if (snapshot) {
            setUsers((prev) =>
              prev.map((row) => (row.id === user.id ? { ...row, results: snapshot } : row)),
            );
          }
        }
      }),
    );
  }, []);

  useEffect(() => {
    const hasRunning = Object.keys(runningAuthenticityUserIds).length > 0;
    if (!hasRunning) return;
    let cancelled = false;
    const tick = async () => {
      if (cancelled) return;
      await syncAuthenticityJobStatus();
      if (cancelled || Object.keys(runningAuthenticityUserIdsRef.current).length === 0) {
        return;
      }
      pollTimerRef.current = setTimeout(tick, 1800);
    };
    pollTimerRef.current = setTimeout(tick, 1800);
    return () => {
      cancelled = true;
      if (pollTimerRef.current) clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    };
  }, [runningAuthenticityUserIds, syncAuthenticityJobStatus]);

  async function openAuthenticityPdf(user: OffboardingReviewPerson): Promise<void> {
    if (!user.userId) return;
    if (offboardingPrimaryAuthenticitySnapshot(user.results).status !== "completed") return;
    setPdfLoadingUserIds((prev) => ({ ...prev, [user.id]: true }));
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));
    try {
      const params = new URLSearchParams({ userId: user.userId });
      if (user.csvEmail) params.set("email", user.csvEmail);
      const res = await fetch(
        `/api/special-projects/offboarding-review/authenticity-pdf?${params.toString()}`,
        { cache: "no-store" },
      );
      const data = (await parseOffboardingFetchJson(res)) as {
        report?: OffboardingAuthenticityPdfInput | UserTaskAuthenticityPdfInput;
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      if (isOffboardingAuthenticityPdfInput(data.report)) {
        downloadOffboardingAuthenticityPdf(data.report);
      } else {
        downloadUserTaskAuthenticityPdf(data.report);
      }
    } catch (error) {
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error ? error.message : "Failed to open PDF report",
      }));
    } finally {
      setPdfLoadingUserIds((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  function handleQaFeedbackConflictsUpdated(
    rowId: string,
    analysis: QaFeedbackConflictsAnalysisResponse,
  ): void {
    setUsers((prev) =>
      prev.map((row) =>
        row.id === rowId
          ? {
              ...row,
              qaFeedbackConflicts: offboardingQaFeedbackConflictsSnapshotFromAnalysis(analysis),
            }
          : row,
      ),
    );
  }

  async function openConflictsPdf(user: OffboardingReviewPerson): Promise<void> {
    if (!user.userId) return;
    if (user.qaFeedbackConflicts.status !== "completed") return;
    setConflictsPdfLoadingUserIds((prev) => ({ ...prev, [user.id]: true }));
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));
    try {
      const cookie =
        sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY)?.trim() ?? "";
      const res = await fetch(
        "/api/special-projects/offboarding-review/qa-feedback-conflicts-pdf",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: user.userId,
            email: user.csvEmail,
            displayName: user.matchedDisplayName ?? user.csvName,
            cookie: cookie || undefined,
          }),
          cache: "no-store",
        },
      );
      const data = (await parseOffboardingFetchJson(res)) as {
        report?: OffboardingQaFeedbackConflictsPdfInput;
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      downloadOffboardingQaFeedbackConflictsPdf(data.report);
    } catch (error) {
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error ? error.message : "Failed to open conflicts PDF report",
      }));
    } finally {
      setConflictsPdfLoadingUserIds((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  async function startQaConflictsReport(user: OffboardingReviewPerson): Promise<void> {
    if (!user.userId) return;
    const cookie =
      sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY)?.trim() ?? "";
    if (!cookie) {
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]: "Paste your fleetai.com session cookie first (Fleet modal or conflicts modal).",
      }));
      return;
    }

    setRunningConflictsUserIds((prev) => ({ ...prev, [user.id]: true }));
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));

    try {
      const fetchRes = await fetch(
        "/api/special-projects/offboarding-review/qa-feedback-conflicts",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cookie,
            userId: user.userId,
            displayName: user.matchedDisplayName ?? user.csvName,
            email: user.csvEmail,
          }),
        },
      );
      const fetchData = (await parseOffboardingFetchJson(fetchRes)) as {
        cases?: OffboardingQaFeedbackConflictsPdfInput["cases"];
        error?: string;
      };
      if (!fetchRes.ok) {
        throw new Error(fetchData.error ?? `Request failed (${fetchRes.status})`);
      }

      const displayName =
        user.matchedDisplayName ?? user.csvName ?? user.userId ?? "Unknown";
      const analyzeRes = await fetch(
        "/api/special-projects/offboarding-review/qa-feedback-conflicts/analyze",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: user.userId,
            email: user.csvEmail,
            displayName,
            cases: fetchData.cases ?? [],
          }),
        },
      );
      const analysis = (await parseOffboardingFetchJson(analyzeRes)) as QaFeedbackConflictsAnalysisResponse & {
        error?: string;
      };
      if (!analyzeRes.ok || !analysis.generatedAtIso) {
        throw new Error(analysis.error ?? `Request failed (${analyzeRes.status})`);
      }

      handleQaFeedbackConflictsUpdated(user.id, analysis);
    } catch (error) {
      setUsers((prev) =>
        prev.map((row) =>
          row.id === user.id
            ? {
                ...row,
                qaFeedbackConflicts: {
                  ...row.qaFeedbackConflicts,
                  status: "failed",
                  error:
                    error instanceof Error
                      ? error.message
                      : "Failed to run potential conflicts report",
                },
              }
            : row,
        ),
      );
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error
            ? error.message
            : "Failed to run potential conflicts report",
      }));
    } finally {
      setRunningConflictsUserIds((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  async function handleExpertTaskStatsUpdated(
    userId: string,
    stats: OffboardingReviewExpertTaskStatsSnapshot,
  ): Promise<void> {
    setUsers((prev) =>
      prev.map((row) =>
        row.userId === userId ? { ...row, expertTaskStats: stats } : row,
      ),
    );
  }

  async function exportAllReportsCombined(user: OffboardingReviewPerson): Promise<void> {
    if (!user.userId) return;
    setCombinedReportsLoadingUserIds((prev) => ({ ...prev, [user.id]: true }));
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));
    try {
      const cookie =
        sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY)?.trim() ?? "";
      const res = await fetch(
        "/api/special-projects/offboarding-review/reports-combined-pdf",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            userId: user.userId,
            email: user.csvEmail ?? null,
            displayName: user.matchedDisplayName ?? user.csvName ?? null,
            cookie: cookie || undefined,
          }),
          cache: "no-store",
        },
      );
      const data = await parseOffboardingFetchJson<{
        report?: { html: string };
        error?: string;
      }>(res);
      if (!res.ok || !data.report?.html) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      downloadOffboardingCombinedReportsPdf(data.report.html);
    } catch (error) {
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error ? error.message : "Failed to export combined reports PDF",
      }));
    } finally {
      setCombinedReportsLoadingUserIds((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  async function openSimilarityPdf(user: OffboardingReviewPerson): Promise<void> {
    if (!user.userId) return;
    if (user.results.similarity.status !== "completed") return;
    setSimilarityPdfLoadingUserIds((prev) => ({ ...prev, [user.id]: true }));
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));
    try {
      const params = new URLSearchParams({ userId: user.userId });
      if (user.csvEmail) params.set("email", user.csvEmail);
      const res = await fetch(
        `/api/special-projects/offboarding-review/similarity-pdf?${params.toString()}`,
        { cache: "no-store" },
      );
      const data = (await parseOffboardingFetchJson(res)) as {
        report?: OffboardingSimilarityPdfInput;
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      downloadOffboardingSimilarityPdf({
        ...data.report,
        displayName: user.matchedDisplayName ?? user.csvName ?? data.report.displayName,
      });
    } catch (error) {
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error ? error.message : "Failed to open similarity PDF report",
      }));
    } finally {
      setSimilarityPdfLoadingUserIds((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  async function openTemplatingPdf(user: OffboardingReviewPerson): Promise<void> {
    if (!user.userId) return;
    if (user.results.templating.status !== "completed") return;
    setTemplatingPdfLoadingUserIds((prev) => ({ ...prev, [user.id]: true }));
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));
    try {
      const params = new URLSearchParams({ userId: user.userId });
      if (user.csvEmail) params.set("email", user.csvEmail);
      const res = await fetch(
        `/api/special-projects/offboarding-review/templating-pdf?${params.toString()}`,
        { cache: "no-store" },
      );
      const data = (await parseOffboardingFetchJson(res)) as {
        report?: OffboardingTemplatingPdfInput;
        error?: string;
      };
      if (!res.ok || !data.report) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      downloadOffboardingTemplatingPdf({
        ...data.report,
        displayName: user.matchedDisplayName ?? user.csvName ?? data.report.displayName,
      });
    } catch (error) {
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error ? error.message : "Failed to open templating PDF report",
      }));
    } finally {
      setTemplatingPdfLoadingUserIds((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  async function waitForAuthenticityJobComplete(
    user: OffboardingReviewPerson,
    pollMs = 2000,
  ): Promise<{ status: string; error?: string }> {
    while (true) {
      const params = new URLSearchParams({ userId: user.userId! });
      if (user.csvEmail) params.set("email", user.csvEmail);
      const res = await fetch(
        `/api/special-projects/offboarding-review/authenticity-report?${params.toString()}`,
        { cache: "no-store" },
      );
      if (!res.ok) {
        await new Promise((resolve) => setTimeout(resolve, pollMs));
        continue;
      }
      const data = (await parseOffboardingFetchJson(res)) as {
        job: { status?: string; error?: string | null } | null;
      };
      const status = data.job?.status;
      if (!status || status === "idle") {
        await new Promise((resolve) => setTimeout(resolve, pollMs));
        continue;
      }
      if (status !== "running") {
        return { status, error: data.job?.error ?? undefined };
      }
      await new Promise((resolve) => setTimeout(resolve, pollMs));
    }
  }

  async function runAllMissingAuthenticityReports(): Promise<void> {
    const queue = usersNeedingAuthenticityReport;
    if (queue.length === 0) return;

    setBulkAuthenticityPending(true);
    setBulkAuthenticityError(null);
    setBulkAuthenticityProgress({ current: 0, total: queue.length });

    let failed = 0;
    for (let index = 0; index < queue.length; index++) {
      const user = queue[index]!;
      const label = user.matchedDisplayName ?? user.csvName ?? user.userId ?? "Unknown";
      setBulkAuthenticityProgress({
        current: index + 1,
        total: queue.length,
        userName: label,
      });
      setRunningUserIds((prev) => ({ ...prev, [user.id]: true }));
      setRunningAuthenticityUserIds((prev) => ({ ...prev, [user.id]: true }));
      setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));

      try {
        const cookie =
          sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY)?.trim() ?? "";
        const res = await fetch(
          "/api/special-projects/offboarding-review/authenticity-report",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              userId: user.userId,
              email: user.csvEmail,
              cookie: cookie || undefined,
            }),
          },
        );
        const json = (await parseOffboardingFetchJson(res)) as { error?: string };
        if (!res.ok) {
          throw new Error(json.error ?? `Request failed (${res.status})`);
        }

        const outcome = await waitForAuthenticityJobComplete(user);
        if (outcome.status === "failed") {
          failed += 1;
          if (outcome.error) {
            setErrorByUserId((prev) => ({ ...prev, [user.id]: outcome.error! }));
          }
        }

        const snapshot = await refreshUserResults(user);
        if (snapshot) {
          setUsers((prev) =>
            prev.map((row) => (row.id === user.id ? { ...row, results: snapshot } : row)),
          );
        }
      } catch (error) {
        failed += 1;
        setErrorByUserId((prev) => ({
          ...prev,
          [user.id]:
            error instanceof Error
              ? error.message
              : "Failed to run authenticity report",
        }));
      } finally {
        setRunningUserIds((prev) => ({ ...prev, [user.id]: false }));
        setRunningAuthenticityUserIds((prev) => {
          const next = { ...prev };
          delete next[user.id];
          return next;
        });
      }
    }

    setBulkAuthenticityPending(false);
    setBulkAuthenticityProgress(null);
    if (failed > 0) {
      setBulkAuthenticityError(
        `${failed} of ${queue.length} authenticity report${queue.length === 1 ? "" : "s"} failed.`,
      );
    }
  }

  async function startAuthenticityReport(user: OffboardingReviewPerson): Promise<void> {
    if (!user.userId || bulkAuthenticityPending) return;
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));
    setRunningUserIds((prev) => ({ ...prev, [user.id]: true }));
    setRunningAuthenticityUserIds((prev) => ({ ...prev, [user.id]: true }));
    try {
      const cookie =
        sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY)?.trim() ?? "";
      const res = await fetch(
        "/api/special-projects/offboarding-review/authenticity-report",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: user.userId,
            email: user.csvEmail,
            cookie: cookie || undefined,
          }),
        },
      );
      const json = (await parseOffboardingFetchJson(res)) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error ?? `Request failed (${res.status})`);
      }
    } catch (error) {
      setRunningUserIds((prev) => ({ ...prev, [user.id]: false }));
      setRunningAuthenticityUserIds((prev) => {
        const next = { ...prev };
        delete next[user.id];
        return next;
      });
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error
            ? error.message
            : "Failed to start authenticity report",
      }));
    }
  }

  async function generateAllReports(user: OffboardingReviewPerson): Promise<void> {
    if (!user.userId) return;
    setGenerateAllReportsLoadingUserIds((prev) => ({ ...prev, [user.id]: true }));
    setErrorByUserId((prev) => ({ ...prev, [user.id]: "" }));
    setRunningUserIds((prev) => ({ ...prev, [user.id]: true }));
    setRunningAuthenticityUserIds((prev) => ({ ...prev, [user.id]: true }));
    try {
      const cookie =
        sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY)?.trim() ?? "";
      const res = await fetch(
        "/api/special-projects/offboarding-review/authenticity-report",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: user.userId,
            email: user.csvEmail,
            cookie: cookie || undefined,
          }),
        },
      );
      const json = (await parseOffboardingFetchJson(res)) as { error?: string };
      if (!res.ok) {
        throw new Error(json.error ?? `Request failed (${res.status})`);
      }

      const outcome = await waitForAuthenticityJobComplete(user);
      if (outcome.status === "failed" && outcome.error) {
        throw new Error(outcome.error);
      }
      const snapshotAfterAuthenticity = await refreshUserResults(user);
      if (snapshotAfterAuthenticity) {
        setUsers((prev) =>
          prev.map((row) =>
            row.id === user.id ? { ...row, results: snapshotAfterAuthenticity } : row,
          ),
        );
      }

      await runChecks(user);
      await runTemplatingCheck(user);
    } catch (error) {
      setErrorByUserId((prev) => ({
        ...prev,
        [user.id]:
          error instanceof Error ? error.message : "Failed to generate all reports",
      }));
    } finally {
      setGenerateAllReportsLoadingUserIds((prev) => ({ ...prev, [user.id]: false }));
      setRunningAuthenticityUserIds((prev) => {
        const next = { ...prev };
        delete next[user.id];
        return next;
      });
      setRunningUserIds((prev) => ({ ...prev, [user.id]: false }));
    }
  }

  const trimmedSearch = searchQuery.trim();
  const isSearchFiltered = trimmedSearch.length > 0;
  const isStatusFiltered = statusFilter !== "all";
  const isFiltered = isSearchFiltered || isStatusFiltered;

  function clearFilters(): void {
    setSearchQuery("");
    setStatusFilter("all");
  }

  const tableHeaderClass =
    "sticky top-0 z-10 bg-zinc-950/95 px-3 py-2.5 font-medium backdrop-blur-sm";

  const tableCellClass = "px-3 py-2.5 align-top";

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40">
      {dashboardMode === "active" ? (
        <>
          <OffboardingReviewAddUser
            roster={dashboardVariant}
            existingUserIds={existingUserIds}
            onUserAdded={handleUserAdded}
          />
          {isTaskWriters ? <OffboardingReviewBulkIngestMissingTasks users={users} /> : null}
        </>
      ) : null}
      {isTaskWriters ? (
        <OffboardingReviewSlackControls
          initialStatus={initialSlackArchiveStatus}
          onArchiveUpdated={(status) => {
            setSlackArchiveReady(status.exists);
            setSlackFetchError(null);
          }}
          onFetchError={(message) => setSlackFetchError(message || null)}
          onFetchComplete={() => {
            if (users.length > 0) void searchAllSlackThreads();
          }}
        />
      ) : null}
      {isTaskWriters && slackFetchError ? (
        <p className="border-b border-zinc-800/80 px-4 py-2 text-xs text-rose-300/90">
          {slackFetchError}
        </p>
      ) : null}
      {isTaskWriters && bulkAuthenticityError ? (
        <p className="border-b border-zinc-800/80 px-4 py-2 text-xs text-rose-300/90">
          {bulkAuthenticityError}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-800/80 px-4 py-2">
        {dashboardMode === "active" ? (
          <Link
            href={otherVariantPath}
            className="rounded-lg border border-violet-800/60 bg-violet-950/25 px-2.5 py-1.5 text-xs text-violet-200/90 transition hover:text-violet-100"
          >
            {otherVariantLabel} dashboard →
          </Link>
        ) : null}
        {dashboardMode === "active" && dashboardCounts.boot > 0 ? (
          <Link
            href={bootPath}
            className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:text-zinc-100"
          >
            Boot users ({dashboardCounts.boot})
          </Link>
        ) : null}
        {dashboardMode === "active" && dashboardCounts.cleared > 0 ? (
          <Link
            href={clearedPath}
            className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:text-zinc-100"
          >
            Cleared users ({dashboardCounts.cleared})
          </Link>
        ) : null}
        {dashboardMode === "boot" ? (
          <Link
            href={activePath}
            className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:text-zinc-100"
          >
            ← Active review ({dashboardCounts.active})
          </Link>
        ) : null}
        {dashboardMode === "boot" && dashboardCounts.cleared > 0 ? (
          <Link
            href={clearedPath}
            className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:text-zinc-100"
          >
            Cleared users ({dashboardCounts.cleared})
          </Link>
        ) : null}
        {dashboardMode === "cleared" ? (
          <Link
            href={activePath}
            className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:text-zinc-100"
          >
            ← Active review ({dashboardCounts.active})
          </Link>
        ) : null}
        {dashboardMode === "cleared" && dashboardCounts.boot > 0 ? (
          <Link
            href={bootPath}
            className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:text-zinc-100"
          >
            Boot users ({dashboardCounts.boot})
          </Link>
        ) : null}
        {isTaskWriters ? (
          <>
            <button
              type="button"
              disabled={!slackArchiveReady || bulkSlackSearchPending || users.length === 0}
              onClick={() => void searchAllSlackThreads()}
              className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {bulkSlackSearchPending ? "Searching all threads…" : "Search all Slack threads"}
            </button>
            <button
              type="button"
              disabled={
                bulkAuthenticityPending ||
                usersNeedingAuthenticityReport.length === 0 ||
                (hasRunningAuthenticity && !bulkAuthenticityPending)
              }
              onClick={() => void runAllMissingAuthenticityReports()}
              className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:text-zinc-100 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {bulkAuthenticityPending
                ? bulkAuthenticityProgress
                  ? `Authenticity report ${bulkAuthenticityProgress.current}/${bulkAuthenticityProgress.total}${
                      bulkAuthenticityProgress.userName
                        ? ` — ${bulkAuthenticityProgress.userName}`
                        : ""
                    }…`
                  : "Starting authenticity reports…"
                : `Run missing authenticity reports (${usersNeedingAuthenticityReport.length})`}
            </button>
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-b border-zinc-800/80 px-4 py-3">
        <label className="flex items-center gap-2 text-sm text-zinc-500">
          <span className="whitespace-nowrap">Sort</span>
          <select
            value={sortMode}
            onChange={(e) =>
              setSortMode(e.target.value as OffboardingReviewDashboardSort)
            }
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-200 focus:border-amber-700/80 focus:outline-none"
          >
            {DASHBOARD_SORT_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        {showStatusFilter ? (
          <label className="flex items-center gap-2 text-sm text-zinc-500">
            <span className="whitespace-nowrap">Status</span>
            <select
              value={statusFilter}
              onChange={(e) => {
                const value = e.target.value;
                setStatusFilter(
                  value === "all" || value === "action_ready"
                    ? value
                    : (value as OffboardingReviewWorkflowStatus),
                );
              }}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-200 focus:border-amber-700/80 focus:outline-none"
            >
              <option value="all">All statuses ({enrichedUsers.length})</option>
              {dashboardMode === "active" ? (
                <option value="action_ready">
                  Action ready — 24h+ since thread ({statusCounts.action_ready})
                </option>
              ) : null}
              {statusFilterOptions.map((status) => (
                <option key={status} value={status}>
                  {offboardingReviewWorkflowStatusLabel(status)} ({statusCounts[status]})
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <label className="flex min-w-[min(100%,16rem)] flex-1 items-center gap-2 text-sm text-zinc-500">
          <span className="whitespace-nowrap">Search users</span>
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Name, email, or user id…"
            autoComplete="off"
            className="w-full max-w-md rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-amber-700/80 focus:outline-none"
          />
        </label>
        {isFiltered ? (
          <>
            <span className="text-xs text-zinc-500">
              {visibleUsers.length} of {users.length} shown
            </span>
            <button
              type="button"
              onClick={clearFilters}
              className="rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-400 transition hover:text-zinc-200"
            >
              Clear filters
            </button>
          </>
        ) : null}
      </div>
      <OffboardingReviewScaledTableShell className="max-h-[min(72vh,calc(100dvh-14rem))]">
        <table className="w-full table-fixed border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-800/80 text-xs uppercase tracking-wide text-zinc-500 shadow-[0_1px_0_0_rgba(39,39,42,0.8)]">
              <th className={`${tableHeaderClass} text-left`}>User</th>
              <th className={`${tableHeaderClass} text-left`}>Status</th>
              <th className={`${tableHeaderClass} text-left`}>Source notes</th>
              {isTaskWriters ? (
                <>
                  <th className={`${tableHeaderClass} text-left`}>Last task created</th>
                  <th className={`${tableHeaderClass} text-left`}>First-draft AHT</th>
                  <th className={`${tableHeaderClass} text-left`}>Authenticity</th>
                  <th className={`${tableHeaderClass} text-left`}>Similarity</th>
                  <th className={`${tableHeaderClass} text-left`}>Templating</th>
                  <th className={`${tableHeaderClass} text-left`}>Slack Thread</th>
                </>
              ) : (
                <>
                  <th className={`${tableHeaderClass} text-left`}>Potential conflicts</th>
                  <th className={`${tableHeaderClass} text-left`}>Provided feedback</th>
                </>
              )}
              <th className={`${tableHeaderClass} text-left`}>Actions</th>
            </tr>
          </thead>
        <tbody className="text-zinc-200">
          {visibleUsers.map((user) => {
            const running = !!runningUserIds[user.id];
            const authenticityRunning = !!runningAuthenticityUserIds[user.id];
            const generateAllReportsLoading = !!generateAllReportsLoadingUserIds[user.id];
            const slackSearching = !!slackSearchUserIds[user.id];
            const slack = user.results.slackThread;
            const pdfLoading = !!pdfLoadingUserIds[user.id];
            const templatingPdfLoading = !!templatingPdfLoadingUserIds[user.id];
            const similarityPdfLoading = !!similarityPdfLoadingUserIds[user.id];
            const combinedReportsLoading = !!combinedReportsLoadingUserIds[user.id];
            const authenticitySnapshot = offboardingPrimaryAuthenticitySnapshot(user.results);
            const authenticityDone = authenticitySnapshot.status === "completed";
            const authenticityFailed = authenticitySnapshot.status === "failed";
            const similarityDone = user.results.similarity.status === "completed";
            const templatingDone = user.results.templating.status === "completed";
            const conflictsRunning = !!runningConflictsUserIds[user.id];
            const conflictsPdfLoading = !!conflictsPdfLoadingUserIds[user.id];
            const conflictsSnapshot = user.qaFeedbackConflicts;
            const conflictsDone = conflictsSnapshot.status === "completed";
            const conflictsFailed = conflictsSnapshot.status === "failed";
            const canRerunConflicts =
              !!user.userId &&
              (conflictsDone || conflictsFailed) &&
              !conflictsRunning;
            const canRerunAuthenticity =
              !!user.userId &&
              (authenticityDone || authenticityFailed) &&
              !authenticityRunning &&
              !bulkAuthenticityPending &&
              !generateAllReportsLoading;
            const recheckUpcoming = isOffboardingRecheckUpcoming(user.recheckAtIso);
            const actionReady24h = user.actionReady24h;
            const rowHighlightClass = actionReady24h
              ? "bg-amber-950/30 ring-1 ring-inset ring-amber-700/50"
              : recheckUpcoming
                ? "bg-sky-950/25 ring-1 ring-inset ring-sky-800/50"
                : "";
            return (
              <tr
                key={user.id}
                className={`border-b border-zinc-800/50 align-top last:border-0 ${rowHighlightClass}`}
              >
                <td className={tableCellClass}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-zinc-100">
                      {user.matchedDisplayName ?? user.csvName ?? "Unknown"}
                    </span>
                    {actionReady24h ? (
                      <span
                        className="rounded-full border border-amber-700/80 bg-amber-950/40 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-amber-100"
                        title={`${OFFBOARDING_ACTION_READY_HOURS_AFTER_THREAD} hours have passed since the Slack thread was created`}
                      >
                        Action ready
                      </span>
                    ) : null}
                    {user.addedManually ? (
                      <span className="rounded-full border border-violet-800/70 bg-violet-950/30 px-2 py-0.5 text-[10px] uppercase tracking-wide text-violet-200/90">
                        Manual
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-1 font-[family-name:var(--font-mono)] text-xs text-zinc-500">
                    {user.csvEmail ?? "No email"}
                  </div>
                  {!user.userId ? (
                    <div className="mt-1 text-xs text-amber-300/90">
                      No Fleet user match (cannot run checks)
                    </div>
                  ) : (
                    <div className="mt-1 text-xs text-zinc-500">user_id: {user.userId}</div>
                  )}
                </td>
                <td className={tableCellClass}>
                  <OffboardingReviewStatusSelect
                    roster={dashboardVariant}
                    user={user}
                    onStatusChange={handleStatusChange}
                  />
                </td>
                <td className={`${tableCellClass} text-xs text-zinc-400`}>
                  <p>{user.conclusion ? `Conclusion: ${user.conclusion}` : "—"}</p>
                  <p className="mt-1">{user.source ? `Source: ${user.source}` : null}</p>
                  <OffboardingReviewNotesPreview
                    notes={user.notes}
                    onEdit={() => setNotesEditUser(user)}
                  />
                </td>
                {isTaskWriters ? (
                  <>
                <td className={`${tableCellClass} text-xs text-zinc-300`}>
                  {lastTaskCreatedLabel(user.latestPromptCreatedAtIso)}
                </td>
                <td className={`${tableCellClass} text-xs text-zinc-300`}>
                  <p>{firstDraftAhtSummary(user.expertTaskStats)}</p>
                  <p className="mt-0.5 text-[11px] text-zinc-500">First-draft avg</p>
                  {user.expertTaskStats.firstDraftAhtByEnvironment.length > 0 ? (
                    <ul className="mt-1 space-y-0.5 text-[11px] text-zinc-500">
                      {firstDraftAhtEnvironmentLines(user.expertTaskStats).map((line) => (
                        <li key={line}>{line}</li>
                      ))}
                    </ul>
                  ) : null}
                  {user.expertTaskStats.acceptanceRate != null ? (
                    <p className="mt-1 text-[11px] text-zinc-500">
                      {user.expertTaskStats.acceptanceRate}% acceptance
                    </p>
                  ) : null}
                  {user.expertTaskStats.fetchedAtIso ? (
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Fleet profile · {dateLabel(user.expertTaskStats.fetchedAtIso)}
                    </p>
                  ) : user.userId ? (
                    <p className="mt-1 text-[11px] text-zinc-500">
                      Run Get My Tasks to pull from Fleet profile
                    </p>
                  ) : null}
                </td>
                <td className={`${tableCellClass} text-xs text-zinc-300`}>
                  {authenticityDone && user.userId ? (
                    <button
                      type="button"
                      disabled={pdfLoading || authenticityRunning}
                      onClick={() => void openAuthenticityPdf(user)}
                      className="group text-left transition disabled:cursor-not-allowed disabled:opacity-50"
                      title="Open authenticity PDF (30 recent QA-reviewed tasks, any lifecycle)"
                    >
                      <p className="text-sky-200/90 underline-offset-2 group-hover:underline">
                        {pdfLoading ? "Opening PDF…" : authenticityText(user.results)}
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-500 group-hover:text-zinc-400">
                        Click to print / save PDF
                      </p>
                    </button>
                  ) : (
                    <p>{authenticityText(user.results)}</p>
                  )}
                  {authenticityRunning ? (
                    <p className="mt-1 inline-flex items-center rounded-full border border-sky-800/70 bg-sky-950/25 px-2 py-0.5 text-[11px] text-sky-200/90">
                      Authenticity report running in background…
                    </p>
                  ) : null}
                  {canRerunAuthenticity ? (
                    <button
                      type="button"
                      disabled={pdfLoading || authenticityRunning}
                      onClick={() => void startAuthenticityReport(user)}
                      className="mt-1 block text-[11px] text-sky-300/90 underline-offset-2 transition hover:text-sky-200 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Re-run authenticity report
                    </button>
                  ) : null}
                  <p className="mt-1 text-zinc-500">
                    Updated {dateLabel(authenticitySnapshot.checkedAtIso)}
                  </p>
                </td>
                <td className={`${tableCellClass} text-xs text-zinc-300`}>
                  {similarityDone && user.userId ? (
                    <button
                      type="button"
                      disabled={similarityPdfLoading}
                      onClick={() => void openSimilarityPdf(user)}
                      className="group text-left transition disabled:cursor-not-allowed disabled:opacity-50"
                      title="Open print-ready similarity PDF report"
                    >
                      <p className="text-sky-200/90 underline-offset-2 group-hover:underline">
                        {similarityPdfLoading ? "Opening PDF…" : similarityText(user.results)}
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-500 group-hover:text-zinc-400">
                        Click to print / save PDF
                      </p>
                    </button>
                  ) : (
                    <p>{similarityText(user.results)}</p>
                  )}
                  <p className="mt-1 text-zinc-500">
                    Updated {dateLabel(user.results.similarity.checkedAtIso)}
                  </p>
                </td>
                <td className={`${tableCellClass} text-xs text-zinc-300`}>
                  {templatingDone && user.userId ? (
                    <button
                      type="button"
                      disabled={templatingPdfLoading || !!templatingUserIds[user.id]}
                      onClick={() => void openTemplatingPdf(user)}
                      className="group text-left transition disabled:cursor-not-allowed disabled:opacity-50"
                      title="Open print-ready templating PDF report"
                    >
                      <p className="text-sky-200/90 underline-offset-2 group-hover:underline">
                        {templatingPdfLoading ? "Opening PDF…" : templatingText(user.results)}
                      </p>
                      <p className="mt-1 text-[11px] text-zinc-500 group-hover:text-zinc-400">
                        Click to print / save PDF
                      </p>
                    </button>
                  ) : (
                    <p>{templatingText(user.results)}</p>
                  )}
                  {user.results.templating.templateGroupCount > 0 ? (
                    <p className="mt-1 text-[11px] text-zinc-500">
                      {user.results.templating.templateGroupCount} shared opening
                      {user.results.templating.templateGroupCount === 1 ? "" : "s"}
                    </p>
                  ) : null}
                  {user.userId ? (
                    <button
                      type="button"
                      disabled={
                        !!templatingUserIds[user.id] ||
                        running ||
                        templatingPdfLoading
                      }
                      onClick={() => void runTemplatingCheck(user)}
                      className="mt-1 block text-[11px] text-sky-300/90 underline-offset-2 transition hover:text-sky-200 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {templatingUserIds[user.id] ? "Checking…" : "Run check"}
                    </button>
                  ) : null}
                  <p className="mt-1 text-zinc-500">
                    Updated {dateLabel(user.results.templating.checkedAtIso)}
                  </p>
                </td>
                <td className={`${tableCellClass} text-xs text-zinc-300`}>
                  {slack.status === "found" && slack.threadUrl ? (
                    <a
                      href={slack.threadUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-sky-200/90 underline-offset-2 hover:underline"
                      title={slack.previewText ?? "Open Slack thread"}
                    >
                      Open thread
                    </a>
                  ) : (
                    <p>{slackThreadText(slack, actionReady24h)}</p>
                  )}
                  {actionReady24h && slack.threadCreatedAtIso ? (
                    <p className="mt-1 text-[11px] font-medium text-amber-200/90">
                      Thread created {dateLabel(slack.threadCreatedAtIso)} — ready for action
                    </p>
                  ) : null}
                  {slack.status === "found" && slack.matchCount > 1 ? (
                    <p className="mt-1 text-[11px] text-zinc-500">
                      {slack.matchCount} matching messages in thread
                    </p>
                  ) : null}
                  <button
                    type="button"
                    disabled={!slackArchiveReady || slackSearching || bulkSlackSearchPending}
                    onClick={() => void searchSlackThread(user)}
                    className="mt-1 block text-[11px] text-sky-300/90 underline-offset-2 transition hover:text-sky-200 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {slackSearching ? "Searching…" : "Find thread"}
                  </button>
                  <p className="mt-1 text-zinc-500">
                    Updated {dateLabel(slack.checkedAtIso)}
                  </p>
                </td>
                  </>
                ) : (
                  <>
                    <td className={`${tableCellClass} text-xs text-zinc-300`}>
                      {conflictsDone && user.userId ? (
                        <button
                          type="button"
                          disabled={conflictsPdfLoading || conflictsRunning}
                          onClick={() => void openConflictsPdf(user)}
                          className="group text-left transition disabled:cursor-not-allowed disabled:opacity-50"
                          title="Open potential conflicts PDF (up to 5 recent tasks with later reviewer feedback)"
                        >
                          <p className="text-sky-200/90 underline-offset-2 group-hover:underline">
                            {conflictsPdfLoading
                              ? "Opening PDF…"
                              : qaFeedbackConflictsText(conflictsSnapshot)}
                          </p>
                          <p className="mt-1 text-[11px] text-zinc-500 group-hover:text-zinc-400">
                            Click to print / save PDF
                          </p>
                        </button>
                      ) : (
                        <p>{qaFeedbackConflictsText(conflictsSnapshot)}</p>
                      )}
                      {conflictsRunning ? (
                        <p className="mt-1 inline-flex items-center rounded-full border border-sky-800/70 bg-sky-950/25 px-2 py-0.5 text-[11px] text-sky-200/90">
                          Conflicts report running…
                        </p>
                      ) : null}
                      {canRerunConflicts ? (
                        <button
                          type="button"
                          disabled={conflictsPdfLoading || conflictsRunning}
                          onClick={() => void startQaConflictsReport(user)}
                          className="mt-1 block text-[11px] text-sky-300/90 underline-offset-2 transition hover:text-sky-200 hover:underline disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          Re-run conflicts report
                        </button>
                      ) : null}
                      <p className="mt-1 text-zinc-500">
                        Updated {dateLabel(conflictsSnapshot.checkedAtIso)}
                      </p>
                    </td>
                    <td className={`${tableCellClass} text-xs text-zinc-300`}>
                      <p>{providedFeedbackText(user)}</p>
                      {user.providedFeedback?.fetchedAtIso ? (
                        <p className="mt-1 text-[11px] text-zinc-500">
                          Fleet fetch · {dateLabel(user.providedFeedback.fetchedAtIso)}
                        </p>
                      ) : user.userId ? (
                        <p className="mt-1 text-[11px] text-zinc-500">
                          Use Get My Feedback to load QA rows from Fleet
                        </p>
                      ) : null}
                    </td>
                  </>
                )}
                <td className={tableCellClass}>
                  {isTaskWriters ? (
                    <OffboardingReviewUserActions
                      user={user}
                      running={!!authenticityRunning}
                      generateAllReportsLoading={generateAllReportsLoading}
                      templatingRunning={!!templatingUserIds[user.id]}
                      templatingPdfLoading={templatingPdfLoading}
                      similarityPdfLoading={similarityPdfLoading}
                      combinedReportsLoading={combinedReportsLoading}
                      onOpenSimilarityPdf={() => void openSimilarityPdf(user)}
                      onOpenTemplatingPdf={() => void openTemplatingPdf(user)}
                      onExportAllReports={() => void exportAllReportsCombined(user)}
                      onExpertTaskStatsUpdated={(userId, stats) =>
                        void handleExpertTaskStatsUpdated(userId, stats)
                      }
                      authenticityRunLabel={authenticityRunLabel(user.results)}
                      error={errorByUserId[user.id]}
                      onGenerateAllReports={() => void generateAllReports(user)}
                      onRunSimilarity={() => void runChecks(user)}
                      onRunAuthenticity={() => void startAuthenticityReport(user)}
                      onRunTemplating={() => void runTemplatingCheck(user)}
                      onError={(message) =>
                        setErrorByUserId((prev) => ({ ...prev, [user.id]: message }))
                      }
                    />
                  ) : (
                    <OffboardingReviewUserActions
                      variant="qa_feedback"
                      user={user}
                      error={errorByUserId[user.id]}
                      onFeedbackFetched={() => router.refresh()}
                      onQaFeedbackConflictsUpdated={(analysis) =>
                        handleQaFeedbackConflictsUpdated(user.id, analysis)
                      }
                      onError={(message) =>
                        setErrorByUserId((prev) => ({ ...prev, [user.id]: message }))
                      }
                    />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
        </table>
      </OffboardingReviewScaledTableShell>
      {users.length === 0 ? (
        <p className="px-5 py-8 text-sm text-zinc-500">
          {emptyDashboardMessage(dashboardMode)}
        </p>
      ) : isFiltered && visibleUsers.length === 0 ? (
        <p className="px-5 py-8 text-sm text-zinc-500">
          {isSearchFiltered && isStatusFiltered ? (
            <>
              No users match status &ldquo;
              {statusFilter === "action_ready"
                ? "Action ready (24h+ since thread)"
                : offboardingReviewWorkflowStatusLabel(
                    statusFilter as OffboardingReviewWorkflowStatus,
                  )}
              &rdquo; and search &ldquo;
              {trimmedSearch}&rdquo;.
            </>
          ) : isStatusFiltered ? (
            <>
              No users with status &ldquo;
              {statusFilter === "action_ready"
                ? "Action ready (24h+ since thread)"
                : offboardingReviewWorkflowStatusLabel(
                    statusFilter as OffboardingReviewWorkflowStatus,
                  )}
              &rdquo;.
            </>
          ) : (
            <>
              No users match &ldquo;{trimmedSearch}&rdquo;. Try another name, email, or user id.
            </>
          )}
        </p>
      ) : null}
      <OffboardingReviewEditNotesModal
        roster={dashboardVariant}
        user={notesEditUser}
        onClose={() => setNotesEditUser(null)}
        onNotesSaved={handleNotesSaved}
      />
    </section>
  );
}
