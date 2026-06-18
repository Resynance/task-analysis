"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function MentorshipSettingsForm(props: {
  initialAutoResolveFleetDisplayNames: boolean;
}) {
  const router = useRouter();
  const [autoResolve, setAutoResolve] = useState(
    props.initialAutoResolveFleetDisplayNames,
  );
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent): Promise<void> {
    event.preventDefault();
    setPending(true);
    setError(null);
    setSaved(null);
    try {
      const res = await fetch("/api/mentorship/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ autoResolveFleetDisplayNames: autoResolve }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      setSaved("Saved.");
      router.refresh();
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Failed to save mentorship settings",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(event) => void handleSubmit(event)} className="space-y-6">
      <label className="flex items-start gap-3 rounded-xl border border-zinc-800/90 bg-zinc-900/40 p-4">
        <input
          type="checkbox"
          checked={autoResolve}
          onChange={(event) => setAutoResolve(event.target.checked)}
          className="mt-0.5 rounded border-zinc-600 bg-zinc-950"
        />
        <span className="text-sm text-zinc-300">
          <span className="font-medium text-zinc-100">
            Resolve Fleet display names automatically
          </span>
          <span className="mt-1 block text-zinc-400">
            When pod members are stored as raw Fleet user ids, mentorship pages
            will look up names from the local Fleet profile cache and, when a
            Fleet session is available, from Fleet Supabase (same API as
            offboarding review). Results are cached in{" "}
            <code className="font-mono text-xs">
              projects/offboarding-review/fleet-profile-cache.json
            </code>
            .
          </span>
        </span>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={pending}
          className="rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-2 text-sm font-medium text-amber-100 transition hover:bg-amber-950/60 disabled:opacity-50"
        >
          {pending ? "Saving…" : "Save settings"}
        </button>
        {saved ? <p className="text-sm text-emerald-300/90">{saved}</p> : null}
        {error ? (
          <p className="text-sm text-rose-300" role="alert">{error}</p>
        ) : null}
      </div>
    </form>
  );
}
