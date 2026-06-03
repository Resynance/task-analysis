"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { generatePodCoachingAction } from "@/app/mentorship/actions";
import type {
  MentorshipPodCoachingSavedPayload,
  MentorshipPodCoachingStoredResult,
} from "@/lib/mentorship-pod-coaching-types";

function GenerateCoachingButton(props: { hasMentees: boolean }) {
  const { pending } = useFormStatus();
  const { hasMentees } = props;

  return (
    <button
      type="submit"
      disabled={pending || !hasMentees}
      aria-busy={pending}
      className="shrink-0 rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-2 text-sm font-medium text-amber-100/95 transition hover:bg-amber-950/55 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {pending ? "Generating…" : "Generate coaching insights"}
    </button>
  );
}

function PendingNotice() {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return (
    <p className="mt-4 rounded-lg border border-amber-900/50 bg-amber-950/25 px-3 py-2 text-sm text-amber-100/90">
      Calling the language model — this usually takes 30–90 seconds. Leave this tab open while the
      page reloads when finished.
    </p>
  );
}

export function MentorshipPodCoachingPanel(props: {
  podId: string;
  podName: string;
  hasMentees: boolean;
  coachingError: string | null;
  initialSavedPayload: MentorshipPodCoachingSavedPayload | null;
  initialSavedRowUpdatedAtIso: string | null;
}) {
  const {
    podId,
    podName,
    hasMentees,
    coachingError,
    initialSavedPayload,
    initialSavedRowUpdatedAtIso,
  } = props;

  const [openContext, setOpenContext] = useState(false);
  const result: MentorshipPodCoachingStoredResult | null =
    initialSavedPayload?.result ?? null;

  const savedLine =
    initialSavedPayload && initialSavedRowUpdatedAtIso
      ? `Last saved ${new Date(initialSavedRowUpdatedAtIso).toLocaleString("en-US", {
          dateStyle: "medium",
          timeStyle: "short",
        })}`
      : initialSavedPayload
        ? `Last saved ${new Date(initialSavedPayload.savedAt).toLocaleString("en-US", {
            dateStyle: "medium",
            timeStyle: "short",
          })}`
        : null;

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/35 p-5">
      <form action={generatePodCoachingAction}>
        <input type="hidden" name="podId" value={podId} />

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
              Coaching insights
            </p>
            <p className="mt-1 max-w-2xl text-sm text-zinc-400">
              Optional LLM review for mentors: pod metrics, QA patterns in feedback mentees created,
              lifecycle
              mix, and Slack engagement when available. Run manually when you want a fresh take —
              not included in the pod PDF export.
            </p>
            {savedLine ? (
              <p className="mt-2 text-xs text-zinc-500">{savedLine}</p>
            ) : null}
          </div>
          <GenerateCoachingButton hasMentees={hasMentees} />
        </div>

        <PendingNotice />

        {coachingError ? (
          <p className="mt-4 rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-sm text-rose-200/95">
            {coachingError}
          </p>
        ) : null}

        <div className="mt-4 border-t border-zinc-800/80 pt-4">
          <button
            type="button"
            onClick={() => setOpenContext((o) => !o)}
            className="text-sm text-zinc-500 underline-offset-2 hover:text-amber-200/90 hover:underline"
          >
            {openContext ? "Hide" : "Add"} extra instructions for the model
          </button>
          {openContext ? (
            <textarea
              name="additionalContext"
              rows={4}
              maxLength={8000}
              placeholder={`e.g. focus on ${podName} iteration rejection themes (unclear prompts vs user story); ignore uneven QA counts…`}
              className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600"
            />
          ) : null}
        </div>
      </form>

      {!hasMentees ? (
        <p className="mt-4 text-sm text-zinc-500">
          Add at least one mentee to generate pod coaching insights.
        </p>
      ) : null}

      {result ? (
        <div className="mt-6 flex flex-col gap-6">
          <div>
            <h3 className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
              Overview
            </h3>
            <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-zinc-200">
              {result.overview}
            </p>
          </div>
          <div>
            <h3 className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
              Strengths
            </h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-300">
              {result.strengths.map((s, i) => (
                <li key={`st-${i}-${s.slice(0, 48)}`}>{s}</li>
              ))}
            </ul>
          </div>
          {result.menteeSpotlights && result.menteeSpotlights.length > 0 ? (
            <div>
              <h3 className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                Mentee spotlights
              </h3>
              <ul className="mt-3 flex flex-col gap-3">
                {result.menteeSpotlights.map((s) => (
                  <li
                    key={s.menteeLabel}
                    className="rounded-xl border border-zinc-800/90 bg-zinc-950/40 px-4 py-3"
                  >
                    <p className="font-medium text-zinc-200">{s.menteeLabel}</p>
                    <p className="mt-1 text-sm text-zinc-400">{s.observation}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
          <div>
            <h3 className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
              Coaching priorities
            </h3>
            <ul className="mt-3 flex flex-col gap-4">
              {result.coachingPriorities.map((p, idx) => (
                <li
                  key={`${idx}-${p.theme}`}
                  className="rounded-xl border border-zinc-800/90 bg-zinc-950/40 p-4"
                >
                  <p className="font-medium text-zinc-100">{p.theme}</p>
                  <p className="mt-2 text-sm text-zinc-400">{p.observation}</p>
                  {p.example?.trim() ? (
                    <div className="mt-3 rounded-lg border border-zinc-800/70 bg-zinc-950/60 px-3 py-2.5">
                      <p className="font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                        Example
                      </p>
                      <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-zinc-300">
                        {p.example}
                      </p>
                    </div>
                  ) : null}
                  <p className="mt-3 font-[family-name:var(--font-mono)] text-[10px] uppercase tracking-[0.18em] text-zinc-600">
                    Suggested actions
                  </p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-zinc-300">
                    {p.coachingActions.map((a, i) => (
                      <li key={`${idx}-a-${i}-${a.slice(0, 32)}`}>{a}</li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          </div>
          <p className="border-t border-zinc-800/80 pt-4 text-xs text-zinc-500">
            {result.dataNote}
          </p>
        </div>
      ) : hasMentees ? (
        <p className="mt-6 text-sm text-zinc-500">
          No saved pod coaching report yet. Generate above when you have mentee task or feedback
          activity in the system.
        </p>
      ) : null}
    </section>
  );
}
