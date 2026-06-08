"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { offboardingReviewWorkflowStatusLabel } from "@/lib/offboarding-review-workflow-status";
import type { OffboardingReviewWorkflowStatus } from "@/lib/offboarding-review-workflow-status";
import type { OffboardingRosterCompareResult } from "@/lib/offboarding-review-roster-compare";
import type { OffboardingRosterSyncPlan } from "@/lib/offboarding-review-roster-sync-shared";
import type { OffboardingReviewDashboardVariant } from "@/lib/offboarding-review-shared";

type Props = {
  roster: OffboardingReviewDashboardVariant;
};

export function OffboardingReviewRosterComparePanel({ roster }: Props) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [compare, setCompare] = useState<OffboardingRosterCompareResult | null>(null);
  const [plan, setPlan] = useState<OffboardingRosterSyncPlan | null>(null);
  const [csvContent, setCsvContent] = useState("");
  const [running, setRunning] = useState(false);
  const [error, setError] = useState("");
  const [statusPolicy, setStatusPolicy] = useState<
    "fill_missing" | "sheet_wins" | "dashboard_wins"
  >("fill_missing");

  async function runCompare(apply: boolean) {
    if (!csvContent.trim()) {
      setError("Upload a CSV export from Google Sheets first.");
      return;
    }
    setRunning(true);
    setError("");
    try {
      const res = await fetch("/api/special-projects/offboarding-review/compare-roster", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          csvContent,
          roster,
          apply,
          statusPolicy,
        }),
      });
      const data = (await res.json()) as {
        compare?: OffboardingRosterCompareResult;
        plan?: OffboardingRosterSyncPlan;
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? `Compare failed (${res.status})`);
      }
      setCompare(data.compare ?? null);
      setPlan(apply ? data.plan ?? null : null);
      if (apply) {
        router.refresh();
      }
    } catch (compareError) {
      setError(compareError instanceof Error ? compareError.message : "Compare failed.");
    } finally {
      setRunning(false);
    }
  }

  async function handleFile(file: File) {
    setCsvContent(await file.text());
    setCompare(null);
    setPlan(null);
    setError("");
  }

  const hasDiff =
    compare &&
    (compare.missingFromDashboard.length > 0 ||
      compare.onlyOnDashboard.length > 0 ||
      compare.differing.length > 0);

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-5">
      <h2 className="text-sm font-medium text-zinc-200">Compare sheet export</h2>
      <p className="mt-2 max-w-3xl text-sm text-zinc-400">
        Export your Google Sheet as CSV (File → Download → CSV), then upload it here. The app
        compares that file to the current dashboard roster (CSV + manually added users + saved
        workflow statuses) and lists missing users, extras, and field differences.
      </p>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void handleFile(file);
          }}
        />
        <button
          type="button"
          disabled={running}
          onClick={() => fileInputRef.current?.click()}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-1.5 text-sm text-zinc-200 hover:border-zinc-600 disabled:opacity-50"
        >
          Choose CSV export
        </button>
        {csvContent ? (
          <span className="text-xs text-zinc-500">File loaded ({csvContent.length} bytes)</span>
        ) : null}
        <button
          type="button"
          disabled={running || !csvContent}
          onClick={() => void runCompare(false)}
          className="rounded-lg border border-violet-900/60 bg-violet-950/40 px-3 py-1.5 text-sm text-violet-100 hover:border-violet-700/80 disabled:opacity-50"
        >
          Compare
        </button>
      </div>

      {hasDiff ? (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="flex items-center gap-2 text-sm text-zinc-400">
            When applying status column
            <select
              value={statusPolicy}
              onChange={(event) =>
                setStatusPolicy(
                  event.target.value as "fill_missing" | "sheet_wins" | "dashboard_wins",
                )
              }
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-sm text-zinc-200"
              disabled={running}
            >
              <option value="fill_missing">Fill missing only</option>
              <option value="sheet_wins">Sheet wins</option>
              <option value="dashboard_wins">Do not import status</option>
            </select>
          </label>
          <button
            type="button"
            disabled={running}
            onClick={() => void runCompare(true)}
            className="rounded-lg border border-emerald-900/60 bg-emerald-950/35 px-3 py-1.5 text-sm text-emerald-100 hover:border-emerald-700/80 disabled:opacity-50"
          >
            Apply merge to local files
          </button>
        </div>
      ) : null}

      {error ? <p className="mt-3 text-sm text-rose-300/90">{error}</p> : null}

      {compare ? (
        <div className="mt-4 space-y-4 text-sm">
          <p className="text-zinc-400">
            Dashboard: {compare.dashboardRowCount} users · Export: {compare.exportRowCount} rows ·
            Matched: {compare.matchedCount} · In sync: {compare.inSyncCount}
          </p>

          {!hasDiff ? (
            <p className="rounded-xl border border-emerald-900/50 bg-emerald-950/25 px-4 py-3 text-emerald-100/90">
              No differences — export matches the dashboard roster.
            </p>
          ) : null}

          {compare.missingFromDashboard.length > 0 ? (
            <CompareSection
              title={`Missing from dashboard (${compare.missingFromDashboard.length})`}
              subtitle="In the sheet export but not on the dashboard. Add these users or import the roster."
            >
              <ul className="mt-2 space-y-1 text-zinc-300">
                {compare.missingFromDashboard.map((row) => (
                  <li key={row.email ?? row.name ?? "unknown"}>
                    {row.email ?? "no email"}
                    {row.name ? ` · ${row.name}` : ""}
                    {row.workflowStatus
                      ? ` · ${formatStatus(row.workflowStatus)}`
                      : ""}
                  </li>
                ))}
              </ul>
            </CompareSection>
          ) : null}

          {compare.onlyOnDashboard.length > 0 ? (
            <CompareSection
              title={`Only on dashboard (${compare.onlyOnDashboard.length})`}
              subtitle="Paste these rows into your sheet export (header matches your uploaded CSV)."
            >
              <OnlyOnDashboardCsvBlock
                csv={compare.onlyOnDashboardCsv}
                downloadFilename={`offboarding-only-on-dashboard-${roster}.csv`}
              />
            </CompareSection>
          ) : null}

          {compare.differing.length > 0 ? (
            <CompareSection
              title={`Field differences (${compare.differing.length})`}
              subtitle="Same person in both; values differ between dashboard and export."
            >
              <ul className="mt-2 space-y-3">
                {compare.differing.map((row) => (
                  <li
                    key={row.email ?? row.userId ?? row.name ?? "unknown"}
                    className="rounded-lg border border-zinc-800/80 bg-zinc-950/50 px-3 py-2"
                  >
                    <p className="font-medium text-zinc-200">
                      {row.email ?? row.userId}
                      {row.name ? ` · ${row.name}` : ""}
                    </p>
                    <ul className="mt-1 space-y-0.5 text-zinc-400">
                      {row.changes.map((change) => (
                        <li key={change.field}>
                          <span className="text-zinc-500">{change.field}:</span> dashboard{" "}
                          <span className="text-zinc-300">{change.from ?? "—"}</span>
                          {" → "}export{" "}
                          <span className="text-zinc-300">{change.to ?? "—"}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </CompareSection>
          ) : null}
        </div>
      ) : null}

      {plan?.applied ? (
        <p className="mt-3 text-sm text-emerald-200/90">
          Applied merge: {plan.addedToCsv.length} added to CSV, {plan.updatedInCsv.length} updated,{" "}
          {plan.statusUpdates.length} status changes.
        </p>
      ) : null}
    </section>
  );
}

function formatStatus(status: OffboardingReviewWorkflowStatus): string {
  return offboardingReviewWorkflowStatusLabel(status);
}

function OnlyOnDashboardCsvBlock({
  csv,
  downloadFilename,
}: {
  csv: string;
  downloadFilename: string;
}) {
  const [copied, setCopied] = useState(false);

  async function copyRowsOnly() {
    const lines = csv.trim().split("\n");
    const body = lines.length > 1 ? lines.slice(1).join("\n") : "";
    await navigator.clipboard.writeText(body ? `${body}\n` : "");
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function copyWithHeader() {
    await navigator.clipboard.writeText(csv);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function downloadCsv() {
    const blob = new Blob([csv.endsWith("\n") ? csv : `${csv}\n`], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = downloadFilename;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="mt-3">
      <div className="mb-2 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={downloadCsv}
          className="rounded-lg border border-amber-900/60 bg-amber-950/35 px-2.5 py-1 text-xs text-amber-100 hover:border-amber-700/80"
        >
          Download CSV
        </button>
        <button
          type="button"
          onClick={() => void copyRowsOnly()}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200 hover:border-zinc-600"
        >
          {copied ? "Copied" : "Copy rows (no header)"}
        </button>
        <button
          type="button"
          onClick={() => void copyWithHeader()}
          className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200 hover:border-zinc-600"
        >
          Copy with header
        </button>
      </div>
      <pre className="max-h-64 overflow-auto rounded-lg border border-zinc-800 bg-zinc-950/80 p-3 font-[family-name:var(--font-mono)] text-xs leading-relaxed text-zinc-300">
        {csv.trimEnd()}
      </pre>
    </div>
  );
}

function CompareSection({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-950/60 p-4">
      <h3 className="font-medium text-zinc-200">{title}</h3>
      <p className="mt-1 text-xs text-zinc-500">{subtitle}</p>
      {children}
    </div>
  );
}
