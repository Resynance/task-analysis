"use client";

import { useState } from "react";
import { useFormStatus } from "react-dom";
import { generateCrossPodAnalysisAction } from "@/app/mentorship/actions";
import type {
  MentorshipCrossPodSavedPayload,
  MentorshipCrossPodStoredResult,
} from "@/lib/mentorship-cross-pod-types";

function GenerateCrossPodButton(props: { hasPods: boolean }) {
  const { pending } = useFormStatus();
  const { hasPods } = props;

  return (
    <button
      type="submit"
      disabled={pending || !hasPods}
      aria-busy={pending}
      className="shrink-0 rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-2 text-sm font-medium text-amber-100/95 transition hover:bg-amber-950/55 disabled:cursor-not-allowed disabled:opacity-50"
    >
      {pending ? "Generating…" : "Generate cross-pod analysis"}
    </button>
  );
}

function PendingNotice() {
  const { pending } = useFormStatus();
  if (!pending) return null;
  return (
    <p className="mt-4 rounded-lg border border-amber-900/50 bg-amber-950/25 px-3 py-2 text-sm text-amber-100/90">
      Building fleet context across all pods — generating missing per-pod coaching insights when
      needed, then calling the language model. This can take several minutes. Leave this tab open;
      the page reloads when finished.
    </p>
  );
}

export function MentorshipCrossPodPanel(props: {
  hasPods: boolean;
  crossPodError: string | null;
  initialSavedPayload: MentorshipCrossPodSavedPayload | null;
  initialSavedRowUpdatedAtIso: string | null;
}) {
  const {
    hasPods,
    crossPodError,
    initialSavedPayload,
    initialSavedRowUpdatedAtIso,
  } = props;

  const [openContext, setOpenContext] = useState(false);
  const result: MentorshipCrossPodStoredResult | null =
    initialSavedPayload?.result ?? null;

  const savedLine =
    initialSavedPayload && initialSavedRowUpdatedAtIso
      ? `Last saved ${new Date(initialSavedRowUpdatedAtIso).toLocaleString("en-US", {
          dateStyle: "medium",
          timeStyle: "short",
        })} · ${initialSavedPayload.podCount} pod${
          initialSavedPayload.podCount === 1 ? "" : "s"
        }${
          initialSavedPayload.podsWithGeneratedCoaching > 0
            ? ` · ${initialSavedPayload.podsWithGeneratedCoaching} pod coaching report${
                initialSavedPayload.podsWithGeneratedCoaching === 1 ? "" : "s"
              } generated for this run`
            : ""
        }`
      : initialSavedPayload
        ? `Last saved ${new Date(initialSavedPayload.savedAt).toLocaleString("en-US", {
            dateStyle: "medium",
            timeStyle: "short",
          })}`
        : null;

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/35 p-5">
      <form action={generateCrossPodAnalysisAction}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
              Cross-pod analysis
            </p>
            <p className="mt-1 max-w-2xl text-sm text-zinc-400">
              Compare all pods using mentee metrics, Slack engagement, and per-pod coaching insights
              (generated automatically when missing). Identifies patterns in stronger pods and
              actions to lift quieter groups — including mentor Slack shout-outs.
            </p>
            {savedLine ? (
              <p className="mt-2 text-xs text-zinc-500">{savedLine}</p>
            ) : null}
          </div>
          <GenerateCrossPodButton hasPods={hasPods} />
        </div>

        <PendingNotice />

        {crossPodError ? (
          <p className="mt-4 rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-sm text-rose-200/95">
            {crossPodError}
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
              placeholder="e.g. prioritize Pods 3 and 5 for engagement; call out mentors who reply quickly on Slack…"
              className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600"
            />
          ) : null}
        </div>
      </form>

      {!hasPods ? (
        <p className="mt-4 text-sm text-zinc-500">
          Create at least one pod to run cross-pod analysis.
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

          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                What&apos;s working
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-300">
                {result.successfulPodPatterns.map((s, i) => (
                  <li key={`ok-${i}-${s.slice(0, 48)}`}>{s}</li>
                ))}
              </ul>
            </div>
            <div>
              <h3 className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                Gaps to address
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-300">
                {result.strugglingPodGaps.map((s, i) => (
                  <li key={`gap-${i}-${s.slice(0, 48)}`}>{s}</li>
                ))}
              </ul>
            </div>
          </div>

          {result.slackHighlights.length > 0 ? (
            <div>
              <h3 className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                Slack highlights
              </h3>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-zinc-300">
                {result.slackHighlights.map((s, i) => (
                  <li key={`slack-${i}-${s.slice(0, 48)}`}>{s}</li>
                ))}
              </ul>
            </div>
          ) : null}

          {result.mentorSpotlights.length > 0 ? (
            <div>
              <h3 className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
                Mentor &amp; Slack leader spotlights
              </h3>
              <ul className="mt-3 flex flex-col gap-3">
                {result.mentorSpotlights.map((s) => (
                  <li
                    key={`${s.podName}-${s.personLabel}`}
                    className="rounded-xl border border-amber-900/40 bg-amber-950/20 px-4 py-3"
                  >
                    <p className="font-medium text-amber-100/95">
                      {s.personLabel}
                      <span className="font-normal text-zinc-500"> · {s.podName}</span>
                    </p>
                    <p className="mt-1 text-sm text-zinc-400">{s.observation}</p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          <div>
            <h3 className="font-[family-name:var(--font-mono)] text-[11px] uppercase tracking-[0.2em] text-zinc-500">
              Cross-pod recommendations
            </h3>
            <ul className="mt-3 flex flex-col gap-4">
              {result.crossPodRecommendations.map((p, idx) => (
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
      ) : hasPods ? (
        <p className="mt-6 text-sm text-zinc-500">
          No saved cross-pod report yet. Generate above when pods have mentee activity and/or Slack
          data in the archive.
        </p>
      ) : null}
    </section>
  );
}
