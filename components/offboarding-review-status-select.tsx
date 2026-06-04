"use client";

import { useState } from "react";
import {
  OFFBOARDING_REVIEW_WORKFLOW_STATUSES,
  formatOffboardingRecheckLabel,
  isOffboardingRecheckDue,
  offboardingReviewWorkflowStatusLabel,
  type OffboardingReviewWorkflowStatus,
} from "@/lib/offboarding-review-workflow-status";
import type {
  OffboardingReviewDashboardVariant,
  OffboardingReviewPerson,
} from "@/lib/offboarding-review-shared";

type StatusUpdate = {
  workflowStatus: OffboardingReviewWorkflowStatus;
  monitoringStartedAtIso: string | null;
  recheckAtIso: string | null;
};

type Props = {
  roster: OffboardingReviewDashboardVariant;
  user: OffboardingReviewPerson;
  onStatusChange: (rowId: string, update: StatusUpdate) => void;
};

export function OffboardingReviewStatusSelect({ roster, user, onStatusChange }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleChange(nextStatus: OffboardingReviewWorkflowStatus): Promise<void> {
    if (nextStatus === user.workflowStatus) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/special-projects/offboarding-review/user-status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user.userId,
          email: user.csvEmail,
          rowId: user.id,
          status: nextStatus,
          roster,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        status?: OffboardingReviewWorkflowStatus;
        monitoringStartedAtIso?: string | null;
        recheckAtIso?: string | null;
      };
      if (!res.ok || !data.status) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      onStatusChange(user.id, {
        workflowStatus: data.status,
        monitoringStartedAtIso: data.monitoringStartedAtIso ?? null,
        recheckAtIso: data.recheckAtIso ?? null,
      });
    } catch (changeError) {
      setError(
        changeError instanceof Error ? changeError.message : "Failed to update status",
      );
    } finally {
      setLoading(false);
    }
  }

  const recheckLabel = formatOffboardingRecheckLabel(user.recheckAtIso);
  const recheckDue = isOffboardingRecheckDue(user.recheckAtIso);

  return (
    <div>
      <select
        value={user.workflowStatus}
        disabled={loading}
        onChange={(e) =>
          void handleChange(e.target.value as OffboardingReviewWorkflowStatus)
        }
        className="w-full min-w-[9rem] rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1.5 text-xs text-zinc-200 focus:border-violet-700/80 focus:outline-none disabled:opacity-50"
        aria-label={`Status for ${user.matchedDisplayName ?? user.csvName ?? "user"}`}
      >
        {OFFBOARDING_REVIEW_WORKFLOW_STATUSES.map((status) => (
          <option key={status} value={status}>
            {offboardingReviewWorkflowStatusLabel(status)}
          </option>
        ))}
      </select>
      {user.workflowStatus === "monitoring" && recheckLabel ? (
        <p
          className={`mt-1.5 text-[11px] ${
            recheckDue ? "text-amber-200/95" : "text-zinc-500"
          }`}
        >
          Recheck: {recheckLabel}
          {recheckDue ? " (due)" : null}
        </p>
      ) : null}
      {error ? (
        <p className="mt-1 text-[11px] text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
