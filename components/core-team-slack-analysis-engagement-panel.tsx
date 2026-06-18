"use client";

import { useCallback, useState } from "react";
import {
  slackEngagementGradeLabel,
  type CoreTeamApplicantSlackEngagementAnalysis,
  type CoreTeamApplicantSlackEngagementGrade,
} from "@/lib/core-team-applications-shared";
import {
  CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS,
  coreTeamSlackAnalysisUserPrimaryLabel,
  type CoreTeamSlackAnalysisUserRow,
} from "@/lib/core-team-slack-analysis-shared";

function gradeTone(grade: CoreTeamApplicantSlackEngagementGrade): string {
  switch (grade) {
    case "excellent":
      return "border-emerald-800/70 bg-emerald-950/35 text-emerald-100";
    case "good":
      return "border-sky-800/70 bg-sky-950/35 text-sky-100";
    case "mixed":
      return "border-amber-800/70 bg-amber-950/35 text-amber-100";
    case "limited":
      return "border-orange-900/60 bg-orange-950/25 text-orange-100/90";
    case "insufficient_data":
      return "border-zinc-700 bg-zinc-900/60 text-zinc-400";
  }
}

function GradeBadge({
  label,
  grade,
}: {
  label: string;
  grade: CoreTeamApplicantSlackEngagementGrade;
}) {
  return (
    <div className="flex items-center gap-2 text-xs">
      <span className="text-zinc-500">{label}</span>
      <span
        className={`rounded-md border px-2 py-0.5 font-medium ${gradeTone(grade)}`}
      >
        {slackEngagementGradeLabel(grade)}
      </span>
    </div>
  );
}

export function CoreTeamSlackAnalysisEngagementPanel({
  user,
  onUpdated,
}: {
  user: CoreTeamSlackAnalysisUserRow;
  onUpdated: (next: CoreTeamSlackAnalysisUserRow) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [openContext, setOpenContext] = useState(false);
  const [additionalContext, setAdditionalContext] = useState("");
  const [expanded, setExpanded] = useState(Boolean(user.slackEngagement));

  const analysis = user.slackEngagement;
  const hasActivity = user.totalActivity > 0;
  const displayName = coreTeamSlackAnalysisUserPrimaryLabel(user);

  const runAnalysis = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(
        "/api/special-projects/core-team-applications/slack-analysis/slack-engagement",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            slackUserId: user.slackUserId,
            displayName,
            additionalContext: additionalContext.trim() || undefined,
          }),
        },
      );
      const data = (await res.json()) as {
        analysis?: CoreTeamApplicantSlackEngagementAnalysis;
        error?: string;
      };
      if (!res.ok || !data.analysis) {
        throw new Error(data.error ?? `Analysis failed (${res.status})`);
      }
      onUpdated({ ...user, slackEngagement: data.analysis });
      setExpanded(true);
    } catch (analysisError) {
      setError(
        analysisError instanceof Error ? analysisError.message : "Analysis failed",
      );
    } finally {
      setLoading(false);
    }
  }, [additionalContext, displayName, onUpdated, user]);

  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-wide text-zinc-600">
            Slack engagement review
          </p>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-zinc-500">
            Same LLM review as core team applications: helpfulness and engagement
            from this user&apos;s designer-channel messages in the last{" "}
            {CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS} days.
          </p>
        </div>
        <button
          type="button"
          disabled={loading || !hasActivity}
          onClick={() => void runAnalysis()}
          className="shrink-0 rounded-lg border border-violet-800/70 bg-violet-950/35 px-3 py-1.5 text-xs font-medium text-violet-100 transition hover:bg-violet-950/55 disabled:opacity-50"
        >
          {loading
            ? "Analyzing…"
            : analysis
              ? "Re-run analysis"
              : "Analyze engagement"}
        </button>
      </div>

      {!hasActivity ? (
        <p className="mt-2 text-xs text-zinc-600">
          No archived messages for this user in the designer channels.
        </p>
      ) : null}

      {loading ? (
        <p className="mt-2 text-xs text-violet-200/80">
          Calling the language model — this usually takes 20–60 seconds.
        </p>
      ) : null}

      {error ? (
        <p className="mt-2 text-xs text-rose-300" role="alert">
          {error}
        </p>
      ) : null}

      <div className="mt-3">
        <button
          type="button"
          onClick={() => setOpenContext((value) => !value)}
          className="text-xs text-zinc-500 underline-offset-2 hover:text-violet-200/90 hover:underline"
        >
          {openContext ? "Hide" : "Add"} extra instructions for the model
        </button>
        {openContext ? (
          <textarea
            value={additionalContext}
            onChange={(event) => setAdditionalContext(event.target.value)}
            rows={3}
            maxLength={8000}
            placeholder="e.g. weight QA-channel replies heavily; look for mentoring-style answers…"
            className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950/60 px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600"
          />
        ) : null}
      </div>

      {analysis ? (
        <div className="mt-4 space-y-3 rounded-lg border border-zinc-800/80 bg-zinc-900/40 p-3">
          <div className="flex flex-wrap gap-4">
            <GradeBadge label="Helpful" grade={analysis.helpfulnessGrade} />
            <GradeBadge label="Engaged" grade={analysis.engagementGrade} />
          </div>
          <p className="text-xs text-zinc-600">
            Analyzed {new Date(analysis.analyzedAtIso).toLocaleString()} ·{" "}
            {analysis.messageStats.transcriptMessageCount} messages across{" "}
            {analysis.messageStats.channelCount} channels
          </p>
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="text-xs text-zinc-500 underline-offset-2 hover:text-zinc-300 hover:underline"
          >
            {expanded ? "Hide details" : "Show details"}
          </button>
          {expanded ? (
            <div className="space-y-3 text-sm text-zinc-300">
              <div>
                <p className="text-[10px] uppercase tracking-wide text-zinc-600">
                  Helpfulness
                </p>
                <p className="mt-1 leading-relaxed">{analysis.helpfulnessSummary}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wide text-zinc-600">
                  Engagement
                </p>
                <p className="mt-1 leading-relaxed">{analysis.engagementSummary}</p>
              </div>
              {analysis.strengths.length > 0 ? (
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-zinc-600">
                    Strengths
                  </p>
                  <ul className="mt-1 list-inside list-disc space-y-0.5 text-zinc-400">
                    {analysis.strengths.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {analysis.concerns.length > 0 ? (
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-zinc-600">
                    Concerns
                  </p>
                  <ul className="mt-1 list-inside list-disc space-y-0.5 text-zinc-400">
                    {analysis.concerns.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {analysis.notableExamples.length > 0 ? (
                <div>
                  <p className="text-[10px] uppercase tracking-wide text-zinc-600">
                    Examples
                  </p>
                  <ul className="mt-1 list-inside list-disc space-y-0.5 text-zinc-400">
                    {analysis.notableExamples.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
              <p className="text-xs leading-relaxed text-zinc-600">{analysis.dataNote}</p>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
