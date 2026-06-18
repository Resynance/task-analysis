"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function MentorshipResolveFleetProfilesButton(props: {
  needingResolutionCount: number;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function handleResolve(): Promise<void> {
    setPending(true);
    setError(null);
    setInfo(null);
    try {
      const res = await fetch("/api/mentorship/resolve-fleet-profiles", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = (await res.json()) as {
        resolved?: Array<{ userId: string; displayName: string }>;
        unresolvedUserIds?: string[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      const resolvedCount = data.resolved?.length ?? 0;
      const unresolvedCount = data.unresolvedUserIds?.length ?? 0;
      if (resolvedCount > 0) {
        setInfo(
          unresolvedCount > 0
            ? `Updated ${resolvedCount} name(s) from Fleet; ${unresolvedCount} id(s) were not found.`
            : `Updated ${resolvedCount} name(s) from Fleet.`,
        );
      } else if (unresolvedCount > 0) {
        setError(`No Fleet profiles found for ${unresolvedCount} user id(s).`);
      } else {
        setInfo("No pod members needed Fleet name resolution.");
      }
      router.refresh();
    } catch (resolveError) {
      setError(
        resolveError instanceof Error
          ? resolveError.message
          : "Failed to resolve Fleet profiles",
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-end gap-1">
      <button
        type="button"
        disabled={pending || props.needingResolutionCount === 0}
        onClick={() => void handleResolve()}
        className="inline-flex items-center rounded-lg border border-sky-800/70 bg-sky-950/35 px-3 py-2 text-xs font-medium text-sky-100/95 transition hover:bg-sky-950/55 disabled:cursor-not-allowed disabled:opacity-50"
        title="Look up names from Fleet Supabase profiles (same API as offboarding review)"
      >
        {pending
          ? "Resolving Fleet profiles…"
          : `Resolve names from Fleet (${props.needingResolutionCount})`}
      </button>
      {info ? <p className="text-[11px] text-emerald-300/90">{info}</p> : null}
      {error ? (
        <p className="text-[11px] text-rose-300" role="alert">{error}</p>
      ) : null}
    </div>
  );
}
