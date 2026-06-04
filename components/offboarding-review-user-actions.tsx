"use client";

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
import {
  OffboardingReviewGetTasksModal,
  type OffboardingReviewModalHandle,
} from "@/components/offboarding-review-get-tasks-modal";
import {
  OffboardingReviewRecentTasksModal,
  type OffboardingReviewRecentTasksModalHandle,
} from "@/components/offboarding-review-recent-tasks-modal";
import {
  offboardingUserHasExportableReports,
  type OffboardingReviewDashboardVariant,
  type OffboardingReviewExpertTaskStatsSnapshot,
  type OffboardingReviewPerson,
} from "@/lib/offboarding-review-shared";
import type { QaFeedbackConflictsAnalysisResponse } from "@/lib/offboarding-qa-feedback-conflicts-types";

type WriterActionsProps = {
  variant?: "task_writers";
  user: OffboardingReviewPerson;
  running: boolean;
  generateAllReportsLoading: boolean;
  templatingRunning: boolean;
  templatingPdfLoading: boolean;
  similarityPdfLoading: boolean;
  combinedReportsLoading: boolean;
  authenticityRunLabel: string;
  error?: string;
  onGenerateAllReports: () => void;
  onRunSimilarity: () => void;
  onRunAuthenticity: () => void;
  onRunTemplating: () => void;
  onOpenSimilarityPdf: () => void;
  onOpenTemplatingPdf: () => void;
  onExportAllReports: () => void;
  onExpertTaskStatsUpdated?: (
    userId: string,
    stats: OffboardingReviewExpertTaskStatsSnapshot,
  ) => void;
  onError: (message: string) => void;
  onFeedbackFetched?: () => void;
};

type QaActionsProps = {
  variant: "qa_feedback";
  user: OffboardingReviewPerson;
  error?: string;
  onFeedbackFetched?: () => void;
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
}: {
  children: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className="block w-full px-3 py-2 text-left text-xs text-zinc-200 transition hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-50"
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
  const menuRef = useRef<HTMLDivElement>(null);
  const getTasksRef = useRef<OffboardingReviewModalHandle>(null);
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
    });
  const analysisBusy =
    writerProps != null &&
    (writerProps.running ||
      writerProps.generateAllReportsLoading ||
      writerProps.templatingRunning ||
      writerProps.similarityPdfLoading);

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
              getTasksRef.current?.open();
              closeMenu();
            }}
          >
            Get My Tasks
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
              ? "Generating all reports…"
              : "Generate all reports"}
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
        </div>
      ) : null}

      {error ? (
        <p className="mt-1 max-w-[12rem] text-[11px] leading-snug text-rose-200" role="alert">
          {error}
        </p>
      ) : null}

      <OffboardingReviewGetTasksModal
        ref={getTasksRef}
        user={user}
        hideTrigger
        onExpertTaskStatsUpdated={writer.onExpertTaskStatsUpdated}
      />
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
