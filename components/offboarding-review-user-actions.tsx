"use client";

import { useEffect, useRef, useState } from "react";
import {
  OffboardingReviewExportTasksPdf,
  type OffboardingReviewExportTasksPdfHandle,
} from "@/components/offboarding-review-export-tasks-pdf";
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
  type OffboardingReviewExpertTaskStatsSnapshot,
  type OffboardingReviewPerson,
} from "@/lib/offboarding-review-shared";

type Props = {
  user: OffboardingReviewPerson;
  running: boolean;
  templatingRunning: boolean;
  templatingPdfLoading: boolean;
  similarityPdfLoading: boolean;
  reportsZipLoading: boolean;
  authenticityRunLabel: string;
  error?: string;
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
};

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

export function OffboardingReviewUserActions({
  user,
  running,
  templatingRunning,
  templatingPdfLoading,
  similarityPdfLoading,
  reportsZipLoading,
  authenticityRunLabel,
  error,
  onRunSimilarity,
  onRunAuthenticity,
  onRunTemplating,
  onOpenSimilarityPdf,
  onOpenTemplatingPdf,
  onExportAllReports,
  onExpertTaskStatsUpdated,
  onError,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const getTasksRef = useRef<OffboardingReviewModalHandle>(null);
  const recentTasksRef = useRef<OffboardingReviewRecentTasksModalHandle>(null);
  const exportPdfRef = useRef<OffboardingReviewExportTasksPdfHandle>(null);

  const disabled = !user.userId;
  const canExportAllReports = offboardingUserHasExportableReports({
    userId: user.userId,
    promptCount: user.promptCount,
    results: user.results,
  });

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
              similarityPdfLoading ||
              user.results.similarity.status !== "completed"
            }
            onClick={() => {
              onOpenSimilarityPdf();
              closeMenu();
            }}
          >
            {similarityPdfLoading ? "Opening similarity PDF…" : "Export similarity PDF"}
          </MenuItem>
          <MenuItem
            disabled={
              disabled ||
              templatingRunning ||
              templatingPdfLoading ||
              user.results.templating.status !== "completed"
            }
            onClick={() => {
              onOpenTemplatingPdf();
              closeMenu();
            }}
          >
            {templatingPdfLoading ? "Opening templating PDF…" : "Export templating PDF"}
          </MenuItem>
          <MenuItem
            disabled={disabled || reportsZipLoading || !canExportAllReports}
            onClick={() => {
              onExportAllReports();
              closeMenu();
            }}
          >
            {reportsZipLoading ? "Building reports zip…" : "Export all reports (.zip)"}
          </MenuItem>

          <div className="my-1 border-t border-zinc-800/80" />

          <MenuSection label="Analysis" />
          <MenuItem
            disabled={disabled || running}
            onClick={() => {
              onRunAuthenticity();
              closeMenu();
            }}
          >
            {running ? "Starting report…" : authenticityRunLabel}
          </MenuItem>
          <MenuItem
            disabled={disabled || running}
            onClick={() => {
              onRunSimilarity();
              closeMenu();
            }}
          >
            {running ? "Running…" : "Run similarity check"}
          </MenuItem>
          <MenuItem
            disabled={disabled || templatingRunning}
            onClick={() => {
              onRunTemplating();
              closeMenu();
            }}
          >
            {templatingRunning ? "Checking…" : "Run templating check"}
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
        onExpertTaskStatsUpdated={onExpertTaskStatsUpdated}
      />
      <OffboardingReviewRecentTasksModal ref={recentTasksRef} user={user} hideTrigger />
      <OffboardingReviewExportTasksPdf
        ref={exportPdfRef}
        user={user}
        hideTrigger
        onError={onError}
      />
    </div>
  );
}
