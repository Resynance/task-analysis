"use client";

import { useCallback, useEffect, useState } from "react";
import type { CoreTeamApplicant } from "@/lib/core-team-applications-shared";

function formatSlackUserIdsForInput(ids: string[]): string {
  return ids.join(", ");
}

export function CoreTeamApplicationsSlackIdEditor({
  applicant,
  onUpdated,
}: {
  applicant: CoreTeamApplicant;
  onUpdated: (next: CoreTeamApplicant) => void;
}) {
  const [draft, setDraft] = useState(formatSlackUserIdsForInput(applicant.slackUserIds));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setDraft(formatSlackUserIdsForInput(applicant.slackUserIds));
    setError("");
  }, [applicant.slackUserIds, applicant.userId]);

  const saveSlackIds = useCallback(async () => {
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/special-projects/core-team-applications/applicants", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: applicant.userId,
          slackUserIds: draft,
        }),
      });
      const data = (await res.json()) as {
        applicant?: CoreTeamApplicant;
        error?: string;
      };
      if (!res.ok || !data.applicant) {
        throw new Error(data.error ?? `Save failed (${res.status})`);
      }
      onUpdated(data.applicant);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Save failed");
    } finally {
      setSaving(false);
    }
  }, [applicant.userId, draft, onUpdated]);

  const dirty =
    draft.trim() !== formatSlackUserIdsForInput(applicant.slackUserIds).trim();

  return (
    <div className="mt-3 border-t border-zinc-800/80 pt-3">
      <p className="mb-1 text-[10px] uppercase tracking-wide text-zinc-600">
        Slack user ID
      </p>
      <p className="mb-2 text-[10px] leading-relaxed text-zinc-600">
        Paste a member id (<code className="text-zinc-500">U…</code>) when Fleet/archive
        matching fails.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start">
        <input
          type="text"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="U01234ABC or <@U01234ABC>"
          className="min-w-0 flex-1 rounded-lg border border-zinc-700 bg-zinc-950/60 px-2.5 py-1.5 font-[family-name:var(--font-mono)] text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-sky-800/70 focus:outline-none focus:ring-1 focus:ring-sky-900/50"
        />
        <button
          type="button"
          disabled={saving || !dirty}
          onClick={() => void saveSlackIds()}
          className="shrink-0 rounded-lg border border-zinc-700 px-2.5 py-1.5 text-xs text-zinc-300 transition hover:border-zinc-600 hover:bg-zinc-800/50 disabled:opacity-50"
        >
          {saving ? "Saving…" : "Save"}
        </button>
      </div>
      {applicant.slackUserIds.length > 0 ? (
        <p className="mt-1.5 font-[family-name:var(--font-mono)] text-[10px] text-zinc-500">
          Saved: {applicant.slackUserIds.join(", ")}
        </p>
      ) : null}
      {error ? (
        <p className="mt-1 text-[10px] text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
