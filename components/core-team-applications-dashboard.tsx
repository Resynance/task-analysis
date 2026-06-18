"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { CoreTeamApplicationsAddApplicant } from "@/components/core-team-applications-add-applicant";
import { CoreTeamApplicationsExportAllReports } from "@/components/core-team-applications-export-all-reports";
import { CoreTeamApplicationsExportReportPdf } from "@/components/core-team-applications-export-report-pdf";
import { CoreTeamApplicationsInterestSurveyImport } from "@/components/core-team-applications-interest-survey-import";
import { CoreTeamApplicationsInterestSurveyPanel } from "@/components/core-team-applications-interest-survey-panel";
import { CoreTeamApplicationsShortlistImport } from "@/components/core-team-applications-shortlist-import";
import { CoreTeamApplicationsShortlistPanel } from "@/components/core-team-applications-shortlist-panel";
import { CoreTeamApplicationsSlackEngagementPanel } from "@/components/core-team-applications-slack-engagement-panel";
import { CoreTeamApplicationsSlackIdEditor } from "@/components/core-team-applications-slack-id-editor";
import { CoreTeamApplicationsSlackControls } from "@/components/core-team-applications-slack-controls";
import { FleetSessionStatusBanner } from "@/components/fleet-session-status-banner";
import {
  slackEngagementGradeLabel,
  type CoreTeamApplicant,
  type CoreTeamApplicantSlackChannelActivity,
  type CoreTeamApplicationsDashboard,
} from "@/lib/core-team-applications-shared";

function formatFetchedAt(iso: string | null): string {
  if (!iso) return "Not fetched";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Not fetched";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function countCell(value: number | null, fallback = "—"): string {
  return value == null ? fallback : String(value);
}

function shortSlackChannelLabel(channelName: string): string {
  return channelName.replace(/^ext-fleet-/i, "");
}

function matchedSlackChannels(
  channels: CoreTeamApplicantSlackChannelActivity[],
): CoreTeamApplicantSlackChannelActivity[] {
  return channels.filter((channel) => !channel.unavailableReason);
}

function matchedSlackChannelCount(applicant: CoreTeamApplicant): number {
  return (
    matchedSlackChannels(applicant.slack.fixedChannels).length +
    matchedSlackChannels(applicant.slack.mentorshipChannels).length
  );
}

function SlackChannelActivityLines({
  channels,
  emptyLabel,
}: {
  channels: CoreTeamApplicantSlackChannelActivity[];
  emptyLabel: string;
}) {
  const visibleChannels = matchedSlackChannels(channels);
  if (visibleChannels.length === 0) {
    return <p className="text-xs text-zinc-600">{emptyLabel}</p>;
  }

  return (
    <ul className="space-y-1 text-xs text-zinc-300">
      {visibleChannels.map((channel) => (
        <li key={`${channel.channelId ?? "missing"}-${channel.channelName}`}>
          <span className="font-[family-name:var(--font-mono)] text-zinc-400">
            #{shortSlackChannelLabel(channel.channelName)}
          </span>
          {": "}
          <span>
            {channel.messageCount} msg · {channel.responseCount} rsp
          </span>
        </li>
      ))}
    </ul>
  );
}

function ApplicantSlackCell({
  applicant,
  onUpdated,
}: {
  applicant: CoreTeamApplicant;
  onUpdated: (next: CoreTeamApplicant) => void;
}) {
  const { slack } = applicant;
  const archiveUnavailable =
    slack.unavailableReason &&
    matchedSlackChannels(slack.fixedChannels).length === 0 &&
    matchedSlackChannels(slack.mentorshipChannels).length === 0;

  return (
    <div className="space-y-3">
      {archiveUnavailable ? (
        <p className="text-xs text-amber-200/80">{slack.unavailableReason}</p>
      ) : (
        <>
          <div>
            <p className="mb-1 text-[10px] uppercase tracking-wide text-zinc-600">
              Designer channels
            </p>
            <SlackChannelActivityLines
              channels={slack.fixedChannels}
              emptyLabel="No designer channel data."
            />
          </div>
          <div>
            <p className="mb-1 text-[10px] uppercase tracking-wide text-zinc-600">
              Mentorship pods
            </p>
            <SlackChannelActivityLines
              channels={slack.mentorshipChannels}
              emptyLabel={
                slack.unavailableReason?.includes("Mentorship")
                  ? slack.unavailableReason
                  : "No mentorship pod channels matched."
              }
            />
          </div>
        </>
      )}
      <CoreTeamApplicationsSlackIdEditor applicant={applicant} onUpdated={onUpdated} />
      <CoreTeamApplicationsSlackEngagementPanel applicant={applicant} onUpdated={onUpdated} />
    </div>
  );
}

function ApplicantRemoveButton({
  applicant,
  onRemoved,
}: {
  applicant: CoreTeamApplicant;
  onRemoved: (userId: string) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const removeApplicant = useCallback(async () => {
    const label = applicant.displayName || applicant.email || applicant.userId;
    if (
      !window.confirm(
        `Remove ${label} from the dashboard? Cached Fleet task/feedback files are kept on disk.`,
      )
    ) {
      return;
    }

    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ userId: applicant.userId });
      const res = await fetch(
        `/api/special-projects/core-team-applications/applicants?${params.toString()}`,
        { method: "DELETE" },
      );
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? `Remove failed (${res.status})`);
      }
      onRemoved(applicant.userId);
    } catch (removeError) {
      setError(removeError instanceof Error ? removeError.message : "Remove failed");
    } finally {
      setLoading(false);
    }
  }, [applicant.displayName, applicant.email, applicant.userId, onRemoved]);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={loading}
        onClick={() => void removeApplicant()}
        className="rounded-lg border border-zinc-700 px-2.5 py-1 text-xs text-zinc-400 transition hover:border-rose-800/70 hover:bg-rose-950/30 hover:text-rose-200 disabled:opacity-50"
      >
        {loading ? "Removing…" : "Remove"}
      </button>
      {error ? (
        <p className="max-w-[14rem] text-right text-[10px] text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ApplicantFetchButton({
  applicant,
  onUpdated,
}: {
  applicant: CoreTeamApplicant;
  onUpdated: (next: CoreTeamApplicant) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/special-projects/core-team-applications/fetch-data", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: applicant.userId,
          displayName: applicant.displayName,
          email: applicant.email,
        }),
      });
      const data = (await res.json()) as {
        applicant?: CoreTeamApplicant;
        error?: string;
      };
      if (!res.ok || !data.applicant) {
        throw new Error(data.error ?? `Fetch failed (${res.status})`);
      }
      onUpdated(data.applicant);
    } catch (fetchError) {
      setError(fetchError instanceof Error ? fetchError.message : "Fetch failed");
    } finally {
      setLoading(false);
    }
  }, [applicant.displayName, applicant.email, applicant.userId, onUpdated]);

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={loading}
        onClick={() => void fetchData()}
        className="rounded-lg border border-sky-800/70 bg-sky-950/30 px-2.5 py-1 text-xs font-medium text-sky-100 transition hover:bg-sky-950/50 disabled:opacity-50"
      >
        {loading ? "Fetching…" : applicant.tasks.fetchedAtIso ? "Refresh Fleet data" : "Fetch Fleet data"}
      </button>
      {error ? (
        <p className="max-w-[14rem] text-right text-[10px] text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ApplicantSummaryChips({ applicant }: { applicant: CoreTeamApplicant }) {
  const slackChannels = matchedSlackChannelCount(applicant);
  const engagement = applicant.slackEngagement;

  return (
    <div className="flex flex-wrap items-center gap-2 text-[10px] text-zinc-500">
      <span>
        {countCell(applicant.tasks.taskCount)} tasks · {countCell(applicant.feedback.feedbackCount)} feedback
      </span>
      <span className="text-zinc-700">·</span>
      <span>{slackChannels} Slack channel{slackChannels === 1 ? "" : "s"}</span>
      {engagement ? (
        <>
          <span className="text-zinc-700">·</span>
          <span>
            LLM {slackEngagementGradeLabel(engagement.helpfulnessGrade)} /{" "}
            {slackEngagementGradeLabel(engagement.engagementGrade)}
          </span>
        </>
      ) : null}
      {applicant.interestSurvey ? (
        <>
          <span className="text-zinc-700">·</span>
          <span>Survey</span>
        </>
      ) : null}
      {applicant.shortlist ? (
        <>
          <span className="text-zinc-700">·</span>
          <span>
            Shortlist
            {applicant.shortlist.rank != null ? ` #${applicant.shortlist.rank}` : ""}
            {applicant.shortlist.tier ? ` (${applicant.shortlist.tier})` : ""}
          </span>
        </>
      ) : null}
    </div>
  );
}

function ApplicantCard({
  applicant,
  expanded,
  onToggle,
  onUpdated,
  onRemoved,
}: {
  applicant: CoreTeamApplicant;
  expanded: boolean;
  onToggle: () => void;
  onUpdated: (next: CoreTeamApplicant) => void;
  onRemoved: (userId: string) => void;
}) {
  return (
    <article className="border-b border-zinc-800/60 last:border-0">
      <div className="flex flex-wrap items-start gap-3 px-4 py-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-zinc-700/80 text-zinc-400 transition hover:border-zinc-600 hover:bg-zinc-800/50 hover:text-zinc-200"
          title={expanded ? "Collapse" : "Expand"}
        >
          <span className="text-sm leading-none">{expanded ? "▾" : "▸"}</span>
        </button>

        <button
          type="button"
          onClick={onToggle}
          className="min-w-0 flex-1 text-left"
        >
          <p className="font-medium text-zinc-100">{applicant.displayName}</p>
          <p className="font-[family-name:var(--font-mono)] text-xs text-zinc-500">
            {applicant.email ?? "No email"}
          </p>
          <ApplicantSummaryChips applicant={applicant} />
        </button>

        <div className="flex flex-col items-end gap-2">
          <ApplicantFetchButton applicant={applicant} onUpdated={onUpdated} />
          <CoreTeamApplicationsExportReportPdf applicant={applicant} />
          <ApplicantRemoveButton applicant={applicant} onRemoved={onRemoved} />
        </div>
      </div>

      {expanded ? (
        <div className="border-t border-zinc-800/60 bg-zinc-950/20 px-4 py-4">
          <div className="grid gap-6 lg:grid-cols-2 xl:grid-cols-4">
            <section>
              <h3 className="mb-2 text-[10px] uppercase tracking-wide text-zinc-600">
                Applicant
              </h3>
              <p className="font-[family-name:var(--font-mono)] text-[10px] text-zinc-600">
                {applicant.userId}
              </p>
              {applicant.fleetExpertUrl ? (
                <a
                  href={applicant.fleetExpertUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-2 inline-block text-xs text-sky-300/90 underline-offset-2 hover:underline"
                >
                  Fleet profile
                </a>
              ) : null}
              <p className="mt-3 text-xs text-zinc-500">
                Tasks fetched: {formatFetchedAt(applicant.tasks.fetchedAtIso)}
              </p>
              <p className="text-xs text-zinc-500">
                Feedback fetched: {formatFetchedAt(applicant.feedback.fetchedAtIso)}
              </p>
            </section>

            <section>
              <h3 className="mb-2 text-[10px] uppercase tracking-wide text-zinc-600">
                Tasks
              </h3>
              <div className="text-sm text-zinc-300">
                <p>{countCell(applicant.tasks.taskCount)} total</p>
                <p className="text-xs text-zinc-500">
                  {countCell(applicant.tasks.ingestedCount)} in library ·{" "}
                  {countCell(applicant.tasks.missingCount)} missing
                </p>
              </div>
            </section>

            <section>
              <h3 className="mb-2 text-[10px] uppercase tracking-wide text-zinc-600">
                Feedback
              </h3>
              <div className="text-sm text-zinc-300">
                <p>{countCell(applicant.feedback.feedbackCount)} total</p>
                <p className="text-xs text-zinc-500">
                  {countCell(applicant.feedback.approvedCount)} approved ·{" "}
                  {countCell(applicant.feedback.rejectedCount)} rejected
                </p>
                {applicant.feedback.missingCount != null &&
                applicant.feedback.missingCount > 0 ? (
                  <p className="text-xs text-amber-200/80">
                    {applicant.feedback.missingCount} not in library
                  </p>
                ) : null}
              </div>
            </section>

            <section className="lg:col-span-2 xl:col-span-4">
              <h3 className="mb-2 text-[10px] uppercase tracking-wide text-zinc-600">
                Slack
              </h3>
              <ApplicantSlackCell applicant={applicant} onUpdated={onUpdated} />
            </section>

            {applicant.interestSurvey ? (
              <section className="lg:col-span-2 xl:col-span-4">
                <CoreTeamApplicationsInterestSurveyPanel survey={applicant.interestSurvey} />
              </section>
            ) : null}

            {applicant.shortlist ? (
              <section className="lg:col-span-2 xl:col-span-4">
                <CoreTeamApplicationsShortlistPanel shortlist={applicant.shortlist} />
              </section>
            ) : null}
          </div>
        </div>
      ) : null}
    </article>
  );
}

export function CoreTeamApplicationsDashboard({
  initialData,
}: {
  initialData: CoreTeamApplicationsDashboard;
}) {
  const [applicants, setApplicants] = useState(initialData.applicants);
  const [expandedUserIds, setExpandedUserIds] = useState<Set<string>>(new Set());
  const [shortlistOnly, setShortlistOnly] = useState(false);

  useEffect(() => {
    setApplicants(initialData.applicants);
  }, [initialData.applicants]);

  const existingUserIds = applicants.map((row) => row.userId);

  function updateApplicant(next: CoreTeamApplicant): void {
    setApplicants((current) =>
      current.map((row) => (row.userId === next.userId ? next : row)),
    );
  }

  function addApplicant(next: CoreTeamApplicant): void {
    setApplicants((current) => {
      const exists = current.some(
        (row) => row.userId.toLowerCase() === next.userId.toLowerCase(),
      );
      if (exists) {
        return current.map((row) =>
          row.userId.toLowerCase() === next.userId.toLowerCase() ? next : row,
        );
      }
      setExpandedUserIds((ids) => new Set([...ids, next.userId]));
      return [next, ...current];
    });
  }

  function removeApplicant(userId: string): void {
    setApplicants((current) =>
      current.filter((row) => row.userId.toLowerCase() !== userId.toLowerCase()),
    );
    setExpandedUserIds((ids) => {
      const next = new Set(ids);
      next.delete(userId);
      return next;
    });
  }

  function toggleApplicant(userId: string): void {
    setExpandedUserIds((ids) => {
      const next = new Set(ids);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  function expandAll(): void {
    setExpandedUserIds(new Set(applicants.map((row) => row.userId)));
  }

  function collapseAll(): void {
    setExpandedUserIds(new Set());
  }

  const visibleApplicants = shortlistOnly
    ? applicants.filter((row) => row.shortlist != null)
    : applicants;

  return (
    <div className="flex flex-col gap-6">
      <FleetSessionStatusBanner />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <CoreTeamApplicationsSlackControls initialStatus={initialData.slackArchive} />
        <Link
          href="/special-projects/core-team-applications/slack-analysis"
          className="shrink-0 rounded-lg border border-emerald-800/60 bg-emerald-950/25 px-3 py-2 text-xs text-emerald-100/90 transition hover:border-emerald-700/70 hover:bg-emerald-950/40"
        >
          View all-user Slack analysis
        </Link>
      </div>

      <CoreTeamApplicationsInterestSurveyImport status={initialData.interestSurvey} />

      <CoreTeamApplicationsShortlistImport status={initialData.shortlist} />

      <label className="flex w-fit items-center gap-2 rounded-xl border border-zinc-800/90 bg-zinc-900/40 px-4 py-3 text-sm text-zinc-300">
        <input
          type="checkbox"
          checked={shortlistOnly}
          onChange={(event) => setShortlistOnly(event.target.checked)}
          className="rounded border-zinc-700 bg-zinc-950"
        />
        Shortlist only — filter the applicant list and batch report export
      </label>

      <CoreTeamApplicationsExportAllReports
        applicantCount={visibleApplicants.length}
        userIds={
          shortlistOnly ? visibleApplicants.map((applicant) => applicant.userId) : undefined
        }
        shortlistOnly={shortlistOnly}
      />

      <section className="overflow-hidden rounded-2xl border border-zinc-800/90 bg-zinc-900/40">
        <CoreTeamApplicationsAddApplicant
          existingUserIds={existingUserIds}
          onApplicantAdded={addApplicant}
        />

        {applicants.length === 0 ? (
          <p className="px-4 py-8 text-sm text-zinc-500">
            No applicants yet. Add someone by name or email to start Fleet task and feedback
            analysis.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 px-4 py-2">
              <p className="text-xs text-zinc-500">
                {visibleApplicants.length} applicant{visibleApplicants.length === 1 ? "" : "s"}
                {shortlistOnly ? " on shortlist" : ""}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={expandAll}
                  className="rounded-md px-2 py-1 text-[10px] text-zinc-500 transition hover:bg-zinc-800/50 hover:text-zinc-300"
                >
                  Expand all
                </button>
                <button
                  type="button"
                  onClick={collapseAll}
                  className="rounded-md px-2 py-1 text-[10px] text-zinc-500 transition hover:bg-zinc-800/50 hover:text-zinc-300"
                >
                  Collapse all
                </button>
              </div>
            </div>
            <div>
              {visibleApplicants.map((applicant) => (
                <ApplicantCard
                  key={applicant.userId}
                  applicant={applicant}
                  expanded={expandedUserIds.has(applicant.userId)}
                  onToggle={() => toggleApplicant(applicant.userId)}
                  onUpdated={updateApplicant}
                  onRemoved={removeApplicant}
                />
              ))}
            </div>
          </>
        )}
      </section>

      <p className="text-xs text-zinc-600">
        Applicant list:{" "}
        <code className="text-zinc-500">{initialData.applicantsFilePath}</code>
        {initialData.applicantsFileExists ? "" : " (will be created on first add)"}. Fleet caches
        reuse{" "}
        <code className="text-zinc-500">projects/offboarding-review/fleet-tasks/</code> and{" "}
        <code className="text-zinc-500">fleet-feedback/</code>.
      </p>
    </div>
  );
}
