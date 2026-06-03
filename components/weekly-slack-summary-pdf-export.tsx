"use client";

import { useEffect, useMemo, useState } from "react";
import { openWeeklySlackSummaryPdf } from "@/lib/weekly-slack-summary-pdf";
import { WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES } from "@/lib/weekly-slack-summary-channels";
import type {
  WeeklySlackSummaryChannelResult,
  WeeklySlackSummaryRunReport,
} from "@/lib/weekly-slack-summary-types";

type Props = {
  report: WeeklySlackSummaryRunReport | null;
  runId?: string | null;
  /** Channels completed so far during an in-progress run. */
  liveChannels?: WeeklySlackSummaryChannelResult[];
  liveMeta?: Pick<
    WeeklySlackSummaryRunReport,
    "windowDays" | "windowStartIso" | "windowEndIso" | "fetchedFromSlack"
  > | null;
};

function buildExportReport(
  report: WeeklySlackSummaryRunReport | null,
  liveChannels: WeeklySlackSummaryChannelResult[],
  liveMeta: Props["liveMeta"],
): WeeklySlackSummaryRunReport | null {
  if (liveChannels.length > 0 && liveMeta) {
    return {
      version: 1,
      windowDays: liveMeta.windowDays,
      windowStartIso: liveMeta.windowStartIso,
      windowEndIso: liveMeta.windowEndIso,
      sqlitePath: report?.sqlitePath ?? "",
      archiveUpdatedAtIso: report?.archiveUpdatedAtIso ?? null,
      fetchedFromSlack: liveMeta.fetchedFromSlack,
      additionalContextPresent: report?.additionalContextPresent ?? false,
      channels: liveChannels,
    };
  }
  return report;
}

export function WeeklySlackSummaryPdfExport({
  report,
  runId = null,
  liveChannels = [],
  liveMeta = null,
}: Props) {
  const exportReport = useMemo(
    () => buildExportReport(report, liveChannels, liveMeta),
    [report, liveChannels, liveMeta],
  );

  const availableNames = useMemo(
    () => new Set(exportReport?.channels.map((c) => c.channelName) ?? []),
    [exportReport],
  );

  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES),
  );
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    if (availableNames.size === 0) return;
    setSelected(new Set(availableNames));
  }, [availableNames]);

  const selectedCount = [...selected].filter((name) => availableNames.has(name)).length;
  const canExport = Boolean(exportReport) && selectedCount > 0;

  function toggleChannel(name: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  }

  function selectAllAvailable() {
    setSelected(new Set(availableNames));
  }

  function clearSelection() {
    setSelected(new Set());
  }

  function exportPdf() {
    if (!exportReport || !canExport) return;
    setPdfError(null);
    try {
      const channels = exportReport.channels.filter((c) =>
        selected.has(c.channelName),
      );
      openWeeklySlackSummaryPdf({
        report: exportReport,
        channels,
        runId,
      });
    } catch (err) {
      setPdfError(
        err instanceof Error ? err.message : "Could not open PDF export.",
      );
    }
  }

  if (!exportReport || availableNames.size === 0) {
    return null;
  }

  return (
    <section className="rounded-xl border border-zinc-800/90 bg-zinc-950/50 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-medium text-zinc-200">Export PDF</h3>
          <p className="mt-1 max-w-xl text-xs text-zinc-500">
            Opens a print dialog — choose <span className="text-zinc-400">Save as PDF</span> to
            download one file with the selected channel summaries.
          </p>
        </div>
        <button
          type="button"
          onClick={exportPdf}
          disabled={!canExport}
          title={
            canExport
              ? "Open print dialog — choose Save as PDF"
              : "Select at least one channel"
          }
          className="shrink-0 rounded-lg border border-zinc-600 bg-zinc-900/80 px-4 py-2 text-sm font-medium text-zinc-200 transition hover:border-zinc-500 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Export PDF ({selectedCount})
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
        <button
          type="button"
          onClick={selectAllAvailable}
          className="text-zinc-500 underline-offset-2 hover:text-amber-200/90 hover:underline"
        >
          Select all
        </button>
        <button
          type="button"
          onClick={clearSelection}
          className="text-zinc-500 underline-offset-2 hover:text-amber-200/90 hover:underline"
        >
          Clear
        </button>
      </div>

      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES.map((name) => {
          const available = availableNames.has(name);
          const checked = selected.has(name);
          return (
            <li key={name}>
              <label
                className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                  available
                    ? "border-zinc-700/80 bg-zinc-900/40 text-zinc-300"
                    : "cursor-not-allowed border-zinc-800/60 bg-zinc-950/30 text-zinc-600"
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={!available}
                  onChange={() => toggleChannel(name)}
                  className="mt-0.5"
                />
                <span className="font-[family-name:var(--font-mono)] text-[11px] leading-snug">
                  #{name}
                  {!available ? (
                    <span className="mt-0.5 block text-[10px] text-zinc-600">
                      Not in this run
                    </span>
                  ) : null}
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      {pdfError ? (
        <p className="mt-3 text-sm text-rose-300/90" role="alert">
          {pdfError}
        </p>
      ) : null}
    </section>
  );
}
