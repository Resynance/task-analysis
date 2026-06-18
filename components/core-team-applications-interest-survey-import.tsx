"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { CoreTeamApplicationsInterestSurveyStatus } from "@/lib/core-team-applications-shared";
import type { CoreTeamInterestSurveyImportResult } from "@/lib/core-team-applications-interest-survey-types";

export function CoreTeamApplicationsInterestSurveyImport({
  status,
}: {
  status: CoreTeamApplicationsInterestSurveyStatus;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<CoreTeamInterestSurveyImportResult | null>(null);
  const [csvPath, setCsvPath] = useState("");

  async function importSurvey(): Promise<void> {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const res = await fetch(
        "/api/special-projects/core-team-applications/import-interest-survey",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            csvPath: csvPath.trim() || undefined,
          }),
        },
      );
      const data = (await res.json()) as {
        result?: CoreTeamInterestSurveyImportResult;
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error ?? "Import failed");
      }
      setResult(data.result);
      router.refresh();
    } catch (importError) {
      setError(importError instanceof Error ? importError.message : "Import failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-4">
      <h2 className="text-sm font-semibold text-zinc-100">Interest application survey</h2>
      <p className="mt-2 text-sm text-zinc-400">
        Import emailed survey responses from CSV to populate applicants and attach answers to
        their reports. Default file:{" "}
        <code className="text-zinc-500">{status.defaultCsvPath}</code>
      </p>

      <div className="mt-4 grid gap-3 md:grid-cols-[minmax(0,1fr)_auto]">
        <label className="block">
          <span className="text-xs uppercase tracking-wide text-zinc-500">
            CSV path (optional)
          </span>
          <input
            type="text"
            value={csvPath}
            onChange={(event) => setCsvPath(event.target.value)}
            placeholder={status.defaultCsvExists ? "Use default path" : "Absolute path to CSV"}
            className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-sm text-zinc-200"
          />
        </label>
        <div className="flex items-end">
          <button
            type="button"
            disabled={loading}
            onClick={() => void importSurvey()}
            className="rounded-full border border-amber-800/60 bg-amber-950/30 px-4 py-2 text-sm font-medium text-amber-200/90 transition hover:border-amber-600/70 hover:bg-amber-900/40 disabled:opacity-50"
          >
            {loading ? "Importing…" : "Import survey CSV"}
          </button>
        </div>
      </div>

      <p className="mt-3 text-xs text-zinc-500">
        {status.responseCount > 0
          ? `${status.responseCount} saved response${status.responseCount === 1 ? "" : "s"}`
          : "No saved responses yet"}
        {status.updatedAtIso
          ? ` · updated ${new Date(status.updatedAtIso).toLocaleString()}`
          : null}
        {!status.defaultCsvExists ? " · Default CSV not found on disk" : null}
      </p>

      {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}

      {result ? (
        <div className="mt-3 rounded-xl border border-emerald-900/50 bg-emerald-950/20 p-3 text-sm text-emerald-100/90">
          <p>
            Imported {result.responseCount} response{result.responseCount === 1 ? "" : "s"} ·{" "}
            {result.applicantsAdded} applicant{result.applicantsAdded === 1 ? "" : "s"} added ·{" "}
            {result.applicantsAlreadyListed} already listed
          </p>
          {result.unmatchedEmails.length > 0 ? (
            <p className="mt-2 text-xs text-amber-200/90">
              {result.unmatchedEmails.length} email
              {result.unmatchedEmails.length === 1 ? "" : "s"} not in users.json — add manually
              via Fleet search: {result.unmatchedEmails.join(", ")}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
