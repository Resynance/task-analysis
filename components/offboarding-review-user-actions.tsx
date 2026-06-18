"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  OffboardingReviewExportFeedbackPdf,
  type OffboardingReviewExportFeedbackPdfHandle,
} from "@/components/offboarding-review-export-feedback-pdf";
import {
  OffboardingReviewExportTasksPdf,
  type OffboardingReviewExportTasksPdfHandle,
} from "@/components/offboarding-review-export-tasks-pdf";
import {
  OffboardingReviewGetFeedbackModal,
  type OffboardingReviewFeedbackModalHandle,
} from "@/components/offboarding-review-get-feedback-modal";
import {
  OffboardingReviewQaConflictsModal,
  type OffboardingReviewQaConflictsModalHandle,
} from "@/components/offboarding-review-qa-conflicts-modal";
import { OffboardingReviewInvestigateProgress } from "@/components/offboarding-review-investigate-progress";
import {
  OffboardingReviewRecentTasksModal,
  type OffboardingReviewRecentTasksModalHandle,
} from "@/components/offboarding-review-recent-tasks-modal";
import { investigateRunSummaryLabel } from "@/lib/offboarding-review-investigate-run-display";
import type { OffboardingInvestigateRun } from "@/lib/offboarding-review-investigate-run-types";
import {
  offboardingUserHasExportableReports,
  type OffboardingReviewDashboardVariant,
  type OffboardingReviewExpertTaskStatsSnapshot,
  type OffboardingReviewPerson,
} from "@/lib/offboarding-review-shared";
import type { QaFeedbackConflictsAnalysisResponse } from "@/lib/offboarding-qa-feedback-conflicts-types";
import type { OffboardingReviewProvidedFeedbackSnapshot } from "@/lib/offboarding-review-shared";

type WriterActionsProps = {
  variant?: "task_writers";
  user: OffboardingReviewPerson;
  running: boolean;
  pangramWriterRunning: boolean;
  generateAllReportsLoading: boolean;
  investigateRun?: OffboardingInvestigateRun | null;
  templatingRunning: boolean;
  templatingPdfLoading: boolean;
  similarityPdfLoading: boolean;
  combinedReportsLoading: boolean;
  authenticityRunLabel: string;
  pangramWriterAuthenticityRunLabel: string;
  error?: string;
  onGenerateAllReports: () => void | Promise<void>;
  onRunSimilarity: () => void;
  onRunAuthenticity: () => void;
  onRunPangramWriterAuthenticity: () => void;
  onRunTemplating: () => void;
  onRunFeedbackFollowThrough: () => void;
  onOpenFeedbackFollowThroughPdf: () => void;
  feedbackFollowThroughRunning: boolean;
  feedbackFollowThroughPdfLoading: boolean;
  onRunHighRejectionReport: () => void;
  onOpenHighRejectionPdf: () => void;
  highRejectionRunning: boolean;
  highRejectionPdfLoading: boolean;
  onOpenSimilarityPdf: () => void;
  onOpenTemplatingPdf: () => void;
  onExportAllReports: () => void;
  onExpertTaskStatsUpdated?: (
    userId: string,
    stats: OffboardingReviewExpertTaskStatsSnapshot,
  ) => void;
  onError: (message: string) => void;
  onFeedbackFetched?: (snapshot: OffboardingReviewProvidedFeedbackSnapshot) => void;
  onRemoveFromDashboard?: () => void | Promise<void>;
  removeFromDashboardPending?: boolean;
};

type QaActionsProps = {
  variant: "qa_feedback";
  user: OffboardingReviewPerson;
  error?: string;
  onFeedbackFetched?: (snapshot: OffboardingReviewProvidedFeedbackSnapshot) => void;
  onQaFeedbackConflictsUpdated?: (analysis: QaFeedbackConflictsAnalysisResponse) => void;
  onError?: (message: string) => void;
};

type Props = WriterActionsProps | QaActionsProps;

function MenuSection({ label }: { label: string }) {
  return (
    <div className="px-3 pb-1 pt-2 text-[10px] font-medium uppercase tracking-wide text-zinc-500">
      {label}
    </div>
  );
}

function MenuItem({
  children,
  disabled,
  onClick,
  tone = "default",
}: {
  children: string;
  disabled?: boolean;
  onClick: () => void;
  tone?: "default" | "danger";
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={`block w-full px-3 py-2 text-left text-xs transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50 ${
        tone === "danger" ? "text-rose-300 hover:text-rose-200" : "text-zinc-200"
      }`}
    >
      {children}
    </button>
  );
}

export function OffboardingReviewUserActions(props: Props) {
  const { user, error } = props;
  const variant: OffboardingReviewDashboardVariant =
    props.variant ?? "task_writers";
  const isQa = variant === "qa_feedback";

  const [menuOpen, setMenuOpen] = useState(false);
  const [getTasksPhase, setGetTasksPhase] = useState<"tasks" | "reports" | null>(
    null,
  );
  const getTasksBusy = getTasksPhase !== null;
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const getFeedbackRef = useRef<OffboardingReviewFeedbackModalHandle>(null);
  const qaConflictsRef = useRef<OffboardingReviewQaConflictsModalHandle>(null);
  const exportFeedbackPdfRef = useRef<OffboardingReviewExportFeedbackPdfHandle>(null);
  const recentTasksRef = useRef<OffboardingReviewRecentTasksModalHandle>(null);
  const exportPdfRef = useRef<OffboardingReviewExportTasksPdfHandle>(null);

  const disabled = !user.userId;
  const writerProps = isQa ? null : (props as WriterActionsProps);
  const canExportAllReports =
    writerProps != null &&
    offboardingUserHasExportableReports({
      userId: user.userId,
      promptCount: user.promptCount,
      results: user.results,
      feedbackFollowThrough: user.feedbackFollowThrough,
      highRejectionReport: user.highRejectionReport,
    });
  const analysisBusy =
    writerProps != null &&
    (writerProps.running ||
      writerProps.pangramWriterRunning ||
      writerProps.generateAllReportsLoading ||
      writerProps.templatingRunning ||
      writerProps.similarityPdfLoading ||
      writerProps.feedbackFollowThroughRunning ||
      writerProps.highRejectionRunning);

  useEffect(() => {
    if (!menuOpen) return;
    function handlePointerDown(event: MouseEvent): void {
      if (menuRef.current?.contains(event.target as Node)) return;
      setMenuOpen(false);
    }
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, [menuOpen]);

  function closeMenu(): void {
    setMenuOpen(false);
  }

  async function runGetMyTasks(): Promise<void> {
    if (!user.userId || getTasksBusy || !writerProps) return;
    if (writerProps.generateAllReportsLoading) return;

    closeMenu();
    setGetTasksPhase("tasks");
    writerProps.onError("");

    try {
      const res = await fetch(
        "/api/special-projects/offboarding-review/fetch-tasks",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userId: user.userId,
            displayName: user.matchedDisplayName ?? user.csvName,
            email: user.csvEmail,
          }),
        },
      );
      const data = (await res.json()) as {
        ingest?: { message?: string };
        expertTaskStats?: OffboardingReviewExpertTaskStatsSnapshot | null;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      if (data.expertTaskStats && user.userId) {
        writerProps.onExpertTaskStatsUpdated?.(user.userId, data.expertTaskStats);
      }
      router.refresh();

      setGetTasksPhase("reports");
      await writerProps.onGenerateAllReports();
    } catch (fetchError) {
      writerProps.onError(
        fetchError instanceof Error
          ? fetchError.message
          : "Failed to retrieve tasks and generate reports",
      );
    } finally {
      setGetTasksPhase(null);
    }
  }

  if (isQa) {
    return (
      <div ref={menuRef} className="relative">
        <button
          type="button"
          disabled={disabled}
          aria-haspopup="menu"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-600 bg-zinc-900/60 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 disabled:cursor-not-allowed disabled:opacity-50"
        >
          Actions
          <span className="text-[10px] text-zinc-500" aria-hidden>
            {menuOpen ? "▴" : "▾"}
          </span>
        </button>

        {menuOpen ? (
          <div
            role="menu"
            className="absolute right-0 z-30 mt-1 w-56 overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-xl"
          >
            <MenuSection label="Fleet" />
            <MenuItem
              disabled={disabled}
              onClick={() => {
                getFeedbackRef.current?.open();
                closeMenu();
              }}
            >
              Get My Feedback
            </MenuItem>
            <MenuItem
              disabled={disabled}
              onClick={() => {
                qaConflictsRef.current?.open();
                closeMenu();
              }}
            >
              Identify potential conflicts
            </MenuItem>

            <div className="my-1 border-t border-zinc-800/80" />

            <MenuSection label="Export" />
            <MenuItem
              disabled={disabled}
              onClick={() => {
                exportFeedbackPdfRef.current?.exportPdf();
                closeMenu();
              }}
            >
              Export feedback PDF
            </MenuItem>
          </div>
        ) : null}

        {error ? (
          <p className="mt-1 max-w-[12rem] text-[11px] leading-snug text-rose-200" role="alert">
            {error}
          </p>
        ) : null}
        <OffboardingReviewGetFeedbackModal
          ref={getFeedbackRef}
          user={user}
          hideTrigger
          onFetched={props.onFeedbackFetched}
        />
        <OffboardingReviewQaConflictsModal
          ref={qaConflictsRef}
          user={user}
          hideTrigger
          onAnalysisComplete={props.onQaFeedbackConflictsUpdated}
        />
        <OffboardingReviewExportFeedbackPdf
          ref={exportFeedbackPdfRef}
          user={user}
          hideTrigger
          onError={props.onError}
        />
      </div>
    );
  }

  const writer = writerProps as WriterActionsProps;

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        disabled={disabled || getTasksBusy || writer.generateAllReportsLoading}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen((open) => !open)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-600 bg-zinc-900/60 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:border-zinc-500 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {getTasksPhase === "tasks"
          ? "Retrieving tasks…"
          : getTasksPhase === "reports" || writer.generateAllReportsLoading
            ? writer.investigateRun
              ? investigateRunSummaryLabel(writer.investigateRun)
              : "Generating reports…"
            : "Actions"}
        <span className="text-[10px] text-zinc-500" aria-hidden>
          {menuOpen ? "▴" : "▾"}
        </span>
      </button>

      {menuOpen ? (
        <div
          role="menu"
          className="absolute right-0 z-30 mt-1 w-56 overflow-hidden rounded-lg border border-zinc-700 bg-zinc-900 py-1 shadow-xl"
        >
          <MenuSection label="Fleet" />
          <MenuItem
            disabled={
              disabled || getTasksBusy || writer.generateAllReportsLoading
            }
            onClick={() => {
              void runGetMyTasks();
            }}
          >
            {getTasksPhase === "tasks"
              ? "Retrieving tasks…"
              : getTasksPhase === "reports"
                ? writer.investigateRun
                  ? investigateRunSummaryLabel(writer.investigateRun)
                  : "Generating reports…"
                : "Get My Tasks"}
          </MenuItem>
          <MenuItem
            disabled={disabled}
            onClick={() => {
              recentTasksRef.current?.open();
              closeMenu();
            }}
          >
            Recent production tasks
          </MenuItem>

          <div className="my-1 border-t border-zinc-800/80" />

          <MenuSection label="Export" />
          <MenuItem
            disabled={disabled}
            onClick={() => {
              exportPdfRef.current?.exportPdf();
              closeMenu();
            }}
          >
            Export tasks PDF
          </MenuItem>
          <MenuItem
            disabled={
              disabled ||
              writer.similarityPdfLoading ||
              user.results.similarity.status !== "completed"
            }
            onClick={() => {
              writer.onOpenSimilarityPdf();
              closeMenu();
            }}
          >
            {writer.similarityPdfLoading
              ? "Opening similarity PDF…"
              : "Export similarity PDF"}
          </MenuItem>
          <MenuItem
            disabled={
              disabled ||
              writer.templatingRunning ||
              writer.templatingPdfLoading ||
              user.results.templating.status !== "completed"
            }
            onClick={() => {
              writer.onOpenTemplatingPdf();
              closeMenu();
            }}
          >
            {writer.templatingPdfLoading
              ? "Opening templating PDF…"
              : "Export templating PDF"}
          </MenuItem>
          <MenuItem
            disabled={
              disabled ||
              writer.feedbackFollowThroughPdfLoading ||
              user.feedbackFollowThrough.status !== "completed"
            }
            onClick={() => {
              writer.onOpenFeedbackFollowThroughPdf();
              closeMenu();
            }}
          >
            {writer.feedbackFollowThroughPdfLoading
              ? "Opening feedback follow-through PDF…"
              : "Export feedback follow-through PDF"}
          </MenuItem>
          <MenuItem
            disabled={
              disabled ||
              writer.highRejectionPdfLoading ||
              user.highRejectionReport.status !== "completed"
            }
            onClick={() => {
              writer.onOpenHighRejectionPdf();
              closeMenu();
            }}
          >
            {writer.highRejectionPdfLoading
              ? "Opening task rejection PDF…"
              : "Export task rejection PDF"}
          </MenuItem>
          <MenuItem
            disabled={
              disabled || writer.combinedReportsLoading || !canExportAllReports
            }
            onClick={() => {
              writer.onExportAllReports();
              closeMenu();
            }}
          >
            {writer.combinedReportsLoading
              ? "Building combined PDF…"
              : "Export all reports (combined PDF)"}
          </MenuItem>

          <div className="my-1 border-t border-zinc-800/80" />

          <MenuSection label="Analysis" />
          <MenuItem
            disabled={disabled || analysisBusy}
            onClick={() => {
              writer.onGenerateAllReports();
              closeMenu();
            }}
          >
            {writer.generateAllReportsLoading
              ? writer.investigateRun
                ? investigateRunSummaryLabel(writer.investigateRun)
                : "Generating all reports…"
              : "Generate all reports"}
          </MenuItem>
          <MenuItem
            disabled={disabled || analysisBusy}
            onClick={() => {
              writer.onRunPangramWriterAuthenticity();
              closeMenu();
            }}
          >
            {writer.pangramWriterRunning
              ? "Starting Pangram report…"
              : writer.pangramWriterAuthenticityRunLabel}
          </MenuItem>
          <MenuItem
            disabled={disabled || analysisBusy}
            onClick={() => {
              writer.onRunAuthenticity();
              closeMenu();
            }}
          >
            {writer.running
              ? "Starting report…"
              : writer.authenticityRunLabel}
          </MenuItem>
          <MenuItem
            disabled={disabled || analysisBusy}
            onClick={() => {
              writer.onRunSimilarity();
              closeMenu();
            }}
          >
            {writer.running ? "Running…" : "Run similarity check"}
          </MenuItem>
          <MenuItem
            disabled={disabled || analysisBusy}
            onClick={() => {
              writer.onRunTemplating();
              closeMenu();
            }}
          >
            {writer.templatingRunning ? "Checking…" : "Run templating check"}
          </MenuItem>
          <MenuItem
            disabled={disabled || analysisBusy}
            onClick={() => {
              writer.onRunFeedbackFollowThrough();
              closeMenu();
            }}
          >
            {writer.feedbackFollowThroughRunning
              ? "Running feedback follow-through…"
              : "Run feedback follow-through"}
          </MenuItem>
          <MenuItem
            disabled={disabled || analysisBusy}
            onClick={() => {
              writer.onRunHighRejectionReport();
              closeMenu();
            }}
          >
            {writer.highRejectionRunning
              ? "Running task rejection report…"
              : "Run task rejection report"}
          </MenuItem>

          {writer.onRemoveFromDashboard ? (
            <>
              <div className="my-1 border-t border-zinc-800/80" />
              <MenuItem
                disabled={writer.removeFromDashboardPending}
                tone="danger"
                onClick={() => {
                  void writer.onRemoveFromDashboard?.();
                  closeMenu();
                }}
              >
                {writer.removeFromDashboardPending
                  ? "Removing from dashboard…"
                  : "Remove from dashboard"}
              </MenuItem>
            </>
          ) : null}
        </div>
      ) : null}

      {writer.generateAllReportsLoading && writer.investigateRun ? (
        <OffboardingReviewInvestigateProgress run={writer.investigateRun} />
      ) : null}

      {error ? (
        <p className="mt-1 max-w-[12rem] text-[11px] leading-snug text-rose-200" role="alert">
          {error}
        </p>
      ) : null}

      <OffboardingReviewRecentTasksModal ref={recentTasksRef} user={user} hideTrigger />
      <OffboardingReviewExportTasksPdf
        ref={exportPdfRef}
        user={user}
        hideTrigger
        onError={writer.onError}
      />
    </div>
  );
}
