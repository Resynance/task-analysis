"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import type { CoreTeamReportsBatchProgressEvent } from "@/lib/core-team-applications-reports-batch-types";

function stepLabel(step: "fleet" | "slack" | "report"): string {
  if (step === "fleet") return "Fleet refresh";
  if (step === "slack") return "Slack analysis";
  return "Report PDF";
}

export function CoreTeamApplicationsExportAllReports({
  applicantCount,
  userIds,
  shortlistOnly = false,
}: {
  applicantCount: number;
  /** When set, only these applicants are included in the batch zip. */
  userIds?: string[];
  shortlistOnly?: boolean;
}) {
  const router = useRouter();
  const abortRef = useRef<AbortController | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [refreshFleet, setRefreshFleet] = useState(true);
  const [runSlackAnalysis, setRunSlackAnalysis] = useState(true);
  const [skipExisting, setSkipExisting] = useState(true);
  const [lastResult, setLastResult] = useState<{
    reportCount: number;
    generatedCount: number;
    skippedCount: number;
    failedCount: number;
  } | null>(null);

  const downloadZip = useCallback(async (downloadUrl: string, filename: string) => {
    const res = await fetch(downloadUrl, { cache: "no-store" });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error ?? `Download failed (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = "noopener";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }, []);

  const applyEvent = useCallback((event: CoreTeamReportsBatchProgressEvent) => {
    if (event.type === "start") {
      const skipped =
        event.skippedExisting > 0
          ? ` · skipping ${event.skippedExisting} with existing reports`
          : "";
      setStatus(
        `Starting batch for ${event.total} applicant${event.total === 1 ? "" : "s"} (${event.toProcess} to process${skipped})…`,
      );
      return;
    }
    if (event.type === "applicant_skipped") {
      setStatus(`Skipped ${event.displayName} — reusing existing report`);
      return;
    }
    if (event.type === "applicant_start") {
      setStatus(
        `[${event.index}/${event.total}] ${event.displayName} — preparing…`,
      );
      return;
    }
    if (event.type === "step_start") {
      setStatus((current) => {
        const prefix = current.match(/^\[\d+\/\d+\][^—]*/)?.[0]?.trim();
        return prefix
          ? `${prefix} — ${stepLabel(event.step)}…`
          : `${stepLabel(event.step)}…`;
      });
      return;
    }
    if (event.type === "step_error") {
      setStatus((current) => `${current} (${stepLabel(event.step)} warning)`);
      return;
    }
    if (event.type === "applicant_done") {
      const suffix = event.reused
        ? " — reused existing report"
        : event.errors.length > 0
          ? ` — ${event.errors.length} warning${event.errors.length === 1 ? "" : "s"}`
          : event.reportFile
            ? " — report saved"
            : " — no report";
      setStatus(`Finished ${event.displayName}${suffix}`);
      return;
    }
    if (event.type === "complete") {
      setLastResult({
        reportCount: event.reportCount,
        generatedCount: event.generatedCount,
        skippedCount: event.skippedCount,
        failedCount: event.failedCount,
      });
      const generatedPart =
        event.generatedCount > 0
          ? `${event.generatedCount} new`
          : "no new reports";
      const skippedPart =
        event.skippedCount > 0 ? ` · ${event.skippedCount} reused` : "";
      setStatus(
        `Done — ${event.reportCount} report${event.reportCount === 1 ? "" : "s"} in zip (${generatedPart}${skippedPart})` +
          (event.failedCount > 0
            ? ` · ${event.failedCount} applicant${event.failedCount === 1 ? "" : "s"} with warnings`
            : ""),
      );
      void downloadZip(event.downloadUrl, event.filename);
      router.refresh();
    }
  }, [downloadZip, router]);

  const runBatch = useCallback(async () => {
    if (applicantCount === 0) return;

    setPending(true);
    setError("");
    setStatus("");
    setLastResult(null);

    const abort = new AbortController();
    abortRef.current = abort;

    try {
      const res = await fetch(
        "/api/special-projects/core-team-applications/reports-zip",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userIds: userIds?.length ? userIds : undefined,
            refreshFleet,
            runSlackAnalysis,
            skipExisting,
          }),
          signal: abort.signal,
        },
      );

      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? `Batch failed (${res.status})`);
      }

      if (!res.body) {
        throw new Error("Empty response body.");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed) continue;
          const event = JSON.parse(trimmed) as CoreTeamReportsBatchProgressEvent;
          if (event.type === "error") {
            throw new Error(event.message);
          }
          applyEvent(event);
        }
      }
    } catch (batchError) {
      if (batchError instanceof Error && batchError.name === "AbortError") return;
      setError(batchError instanceof Error ? batchError.message : "Batch failed.");
    } finally {
      setPending(false);
      abortRef.current = null;
    }
  }, [applicantCount, applyEvent, refreshFleet, runSlackAnalysis, skipExisting, userIds]);

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-4">
      <h2 className="text-sm font-semibold text-zinc-100">Batch application reports</h2>
      <p className="mt-2 text-sm text-zinc-400">
        {shortlistOnly
          ? "For shortlisted applicants only, refresh Fleet task/feedback data, run Slack LLM engagement analysis, generate a PDF report, and download everything as a zip."
          : "For every applicant on the dashboard, refresh Fleet task/feedback data, run Slack LLM engagement analysis, generate a PDF report, and download everything as a zip."}
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-4 text-sm text-zinc-300">
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={refreshFleet}
            disabled={pending}
            onChange={(event) => setRefreshFleet(event.target.checked)}
            className="rounded border-zinc-700 bg-zinc-950"
          />
          Refresh Fleet data
        </label>
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={runSlackAnalysis}
            disabled={pending}
            onChange={(event) => setRunSlackAnalysis(event.target.checked)}
            className="rounded border-zinc-700 bg-zinc-950"
          />
          Run Slack LLM analysis
        </label>
        <label className="inline-flex items-center gap-2">
          <input
            type="checkbox"
            checked={skipExisting}
            disabled={pending}
            onChange={(event) => setSkipExisting(event.target.checked)}
            className="rounded border-zinc-700 bg-zinc-950"
          />
          Skip applicants with existing reports
        </label>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={pending || applicantCount === 0}
          onClick={() => void runBatch()}
          className="rounded-full border border-violet-800/70 bg-violet-950/30 px-4 py-2 text-sm font-medium text-violet-100 transition hover:border-violet-600/70 hover:bg-violet-900/40 disabled:opacity-50"
        >
          {pending
            ? "Building reports…"
            : shortlistOnly
              ? `Build shortlist reports (.zip)`
              : `Build all reports (.zip)`}
        </button>
        {pending ? (
          <button
            type="button"
            onClick={() => abortRef.current?.abort()}
            className="rounded-full border border-zinc-700 px-3 py-2 text-xs text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200"
          >
            Cancel
          </button>
        ) : null}
      </div>

      {applicantCount === 0 ? (
        <p className="mt-3 text-xs text-zinc-500">
          {shortlistOnly
            ? "No shortlisted applicants to export. Import the shortlist CSV or turn off “Shortlist only”."
            : "Add applicants before running a batch export."}
        </p>
      ) : (
        <p className="mt-3 text-xs text-zinc-500">
          {applicantCount} applicant{applicantCount === 1 ? "" : "s"}
          {shortlistOnly ? " on shortlist" : ""} · may take several minutes · requires Fleet login
          {runSlackAnalysis ? " and LLM config" : ""}
        </p>
      )}

      {status ? <p className="mt-3 text-sm text-zinc-300">{status}</p> : null}
      {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}
      {lastResult && !pending ? (
        <p className="mt-2 text-xs text-emerald-200/90">
          Zip downloaded with {lastResult.reportCount} report
          {lastResult.reportCount === 1 ? "" : "s"}
          {lastResult.generatedCount > 0
            ? ` (${lastResult.generatedCount} new`
            : ""}
          {lastResult.skippedCount > 0
            ? `${lastResult.generatedCount > 0 ? ", " : " ("}${lastResult.skippedCount} reused`
            : ""}
          {lastResult.generatedCount > 0 || lastResult.skippedCount > 0 ? ")" : ""}
          {lastResult.failedCount > 0
            ? ` · ${lastResult.failedCount} applicant${lastResult.failedCount === 1 ? "" : "s"} had warnings (see manifest.json in zip)`
            : ""}
          .
        </p>
      ) : null}
    </section>
  );
}
