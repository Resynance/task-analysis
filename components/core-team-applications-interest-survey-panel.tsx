"use client";

import type { CoreTeamInterestSurveyResponse } from "@/lib/core-team-applications-interest-survey-types";

function formatSubmittedAt(iso: string | null, raw: string | null): string {
  if (iso) {
    return new Date(iso).toLocaleString(undefined, {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }
  return raw ?? "Unknown";
}

export function CoreTeamApplicationsInterestSurveyPanel({
  survey,
}: {
  survey: CoreTeamInterestSurveyResponse;
}) {
  return (
    <section className="space-y-4">
      <div>
        <h3 className="mb-2 text-[10px] uppercase tracking-wide text-zinc-600">
          Interest application survey
        </h3>
        <p className="text-xs text-zinc-500">
          Submitted {formatSubmittedAt(survey.submittedAtIso, survey.submittedAtRaw)}
          {survey.totalScore ? ` · Total score: ${survey.totalScore}` : null}
        </p>
      </div>

      <div className="space-y-4">
        {survey.answers.map((answer) => (
          <article
            key={answer.question}
            className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-3"
          >
            <h4 className="text-sm font-medium text-zinc-200">{answer.question}</h4>
            <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-300">{answer.answer}</p>
            {answer.score ? (
              <p className="mt-2 text-xs text-zinc-500">Score: {answer.score}</p>
            ) : null}
            {answer.feedback ? (
              <p className="mt-1 text-xs text-zinc-500">Feedback: {answer.feedback}</p>
            ) : null}
          </article>
        ))}
      </div>
    </section>
  );
}
