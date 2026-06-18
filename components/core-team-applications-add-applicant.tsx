"use client";

import { useEffect, useMemo, useState } from "react";
import { parseFleetExpertProfileUrl } from "@/lib/fleet-expert-profile-url";
import type { CoreTeamApplicantLookupMatch } from "@/lib/core-team-applications-shared";

type Props = {
  existingUserIds: string[];
  onApplicantAdded: (applicant: import("@/lib/core-team-applications-shared").CoreTeamApplicant) => void;
};

type LookupResponse = {
  matches?: CoreTeamApplicantLookupMatch[];
  error?: string;
  source?: string;
  fleetUnavailable?: boolean;
};

export function CoreTeamApplicationsAddApplicant({
  existingUserIds,
  onApplicantAdded,
}: Props) {
  const [query, setQuery] = useState("");
  const [profileUrl, setProfileUrl] = useState("");
  const [matches, setMatches] = useState<CoreTeamApplicantLookupMatch[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [fleetSearchLoading, setFleetSearchLoading] = useState(false);
  const [addLoading, setAddLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [lookupSource, setLookupSource] = useState<string | null>(null);
  const [fleetUnavailable, setFleetUnavailable] = useState(false);
  const [fleetSearched, setFleetSearched] = useState(false);

  const existingIdSet = useMemo(
    () => new Set(existingUserIds.map((id) => id.toLowerCase())),
    [existingUserIds],
  );

  const trimmedQuery = query.trim();
  const trimmedProfileUrl = profileUrl.trim();
  const parsedProfileUrl = useMemo(
    () => (trimmedProfileUrl ? parseFleetExpertProfileUrl(trimmedProfileUrl) : null),
    [trimmedProfileUrl],
  );

  useEffect(() => {
    if (trimmedQuery.length < 2) {
      setMatches([]);
      setLookupLoading(false);
      setLookupSource(null);
      setFleetSearched(false);
      return;
    }

    const controller = new AbortController();
    setLookupLoading(true);
    setFleetSearched(false);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const params = new URLSearchParams({ q: trimmedQuery, fleet: "0" });
          const res = await fetch(
            `/api/special-projects/core-team-applications/user-lookup?${params.toString()}`,
            { signal: controller.signal, cache: "no-store" },
          );
          const data = (await res.json()) as LookupResponse;
          if (!res.ok) {
            throw new Error(data.error ?? `Lookup failed (${res.status})`);
          }
          setMatches(data.matches ?? []);
          setLookupSource(data.source ?? "local");
          setFleetUnavailable(Boolean(data.fleetUnavailable));
          setError("");
        } catch (lookupError) {
          if (controller.signal.aborted) return;
          setMatches([]);
          setError(
            lookupError instanceof Error ? lookupError.message : "Lookup failed",
          );
        } finally {
          if (!controller.signal.aborted) setLookupLoading(false);
        }
      })();
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmedQuery]);

  async function searchFleet(): Promise<void> {
    if (trimmedQuery.length < 2) return;
    setFleetSearchLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ q: trimmedQuery, fleetOnly: "1" });
      const res = await fetch(
        `/api/special-projects/core-team-applications/user-lookup?${params.toString()}`,
        { cache: "no-store" },
      );
      const data = (await res.json()) as LookupResponse;
      if (!res.ok) {
        throw new Error(data.error ?? `Fleet search failed (${res.status})`);
      }
      setMatches(data.matches ?? []);
      setLookupSource(data.source ?? "fleet");
      setFleetUnavailable(false);
      setFleetSearched(true);
    } catch (fleetError) {
      setError(fleetError instanceof Error ? fleetError.message : "Fleet search failed");
    } finally {
      setFleetSearchLoading(false);
    }
  }

  async function addApplicant(input: {
    userId?: string;
    displayName?: string;
    email?: string | null;
    query?: string;
    profileUrl?: string;
  }): Promise<void> {
    setAddLoading(true);
    setError("");
    setInfo("");
    try {
      const res = await fetch("/api/special-projects/core-team-applications/applicants", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(input),
      });
      const data = (await res.json()) as {
        applicant?: import("@/lib/core-team-applications-shared").CoreTeamApplicant;
        alreadyListed?: boolean;
        matches?: CoreTeamApplicantLookupMatch[];
        error?: string;
      };

      if (res.status === 409 && data.matches?.length) {
        setMatches(data.matches);
        setError(data.error ?? "Multiple users match — pick one below.");
        return;
      }

      if (!res.ok || !data.applicant) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }

      onApplicantAdded(data.applicant);
      setQuery("");
      setProfileUrl("");
      setMatches([]);
      setFleetSearched(false);
      setInfo(
        data.alreadyListed
          ? `${data.applicant.displayName} is already on the dashboard.`
          : `Added ${data.applicant.displayName}.`,
      );
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Failed to add applicant");
    } finally {
      setAddLoading(false);
    }
  }

  const showFleetSearchPrompt =
    trimmedQuery.length >= 2 &&
    !lookupLoading &&
    !fleetSearchLoading &&
    matches.length === 0 &&
    !fleetSearched;

  return (
    <div className="flex flex-col gap-2 border-b border-zinc-800/80 px-4 py-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[min(100%,14rem)] flex-1 flex-col gap-1 text-sm text-zinc-500">
          <span>Add applicant by name or email</span>
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setError("");
              setInfo("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                if (trimmedQuery) void addApplicant({ query: trimmedQuery });
              }
            }}
            placeholder="Search users.json first…"
            autoComplete="off"
            disabled={addLoading}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-amber-700/80 focus:outline-none disabled:opacity-50"
          />
        </label>
        <button
          type="button"
          disabled={addLoading || trimmedQuery.length === 0}
          onClick={() => void addApplicant({ query: trimmedQuery })}
          className="rounded-lg border border-amber-800/80 bg-amber-950/40 px-3 py-1.5 text-sm font-medium text-amber-100 transition hover:bg-amber-950/70 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {addLoading ? "Adding…" : "Add applicant"}
        </button>
        <button
          type="button"
          disabled={addLoading || fleetSearchLoading || trimmedQuery.length < 2}
          onClick={() => void searchFleet()}
          className="rounded-lg border border-sky-800/70 bg-sky-950/30 px-3 py-1.5 text-sm font-medium text-sky-100 transition hover:bg-sky-950/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {fleetSearchLoading ? "Searching Fleet…" : "Search Fleet team"}
        </button>
      </div>

      <div className="space-y-2">
        <p className="text-xs text-zinc-500">
          Type-ahead searches <code className="text-zinc-400">users.json</code>. Use{" "}
          <span className="text-zinc-400">Search Fleet team</span> when someone is not listed
          locally. Fleet lookup uses the server session from{" "}
          <code className="text-zinc-400">npm run fleet:login</code>.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-[min(100%,14rem)] flex-1 flex-col gap-1 text-sm text-zinc-500">
            <span>Add by Fleet expert profile URL</span>
            <input
              type="url"
              value={profileUrl}
              onChange={(e) => {
                setProfileUrl(e.target.value);
                setError("");
                setInfo("");
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  if (parsedProfileUrl) {
                    void addApplicant({ profileUrl: trimmedProfileUrl });
                  }
                }
              }}
              placeholder="https://fleetai.com/dashboard/data/experts/…"
              autoComplete="off"
              disabled={addLoading}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-[family-name:var(--font-mono)] text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-700/80 focus:outline-none disabled:opacity-50"
            />
          </label>
          <button
            type="button"
            disabled={addLoading || !parsedProfileUrl}
            onClick={() => void addApplicant({ profileUrl: trimmedProfileUrl })}
            className="rounded-lg border border-amber-800/80 bg-amber-950/40 px-3 py-1.5 text-sm font-medium text-amber-100 transition hover:bg-amber-950/70 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {addLoading ? "Adding…" : "Add from URL"}
          </button>
        </div>
      </div>

      {trimmedProfileUrl && !parsedProfileUrl ? (
        <p className="text-xs text-rose-300/90">
          Paste a Fleet expert profile URL (…/dashboard/data/experts/&lt;user-id&gt;) or a user
          UUID.
        </p>
      ) : null}

      {parsedProfileUrl ? (
        <p className="font-[family-name:var(--font-mono)] text-xs text-zinc-500">
          Fleet user id: {parsedProfileUrl.userId}
          {existingIdSet.has(parsedProfileUrl.userId) ? " · already on dashboard" : ""}
        </p>
      ) : null}

      {lookupLoading ? <p className="text-xs text-zinc-500">Searching users.json…</p> : null}
      {fleetSearchLoading ? (
        <p className="text-xs text-zinc-500">Searching Fleet team…</p>
      ) : null}

      {lookupSource && matches.length > 0 ? (
        <p className="text-xs text-zinc-600">
          {lookupSource === "fleet"
            ? "Showing Fleet team matches."
            : lookupSource === "local"
              ? "Showing users.json matches."
              : "Showing users.json and Fleet matches."}
        </p>
      ) : null}

      {matches.length > 0 && trimmedQuery.length >= 2 ? (
        <ul className="max-h-40 overflow-y-auto rounded-lg border border-zinc-800/80 bg-zinc-950/60">
          {matches.map((match) => {
            const onDashboard = existingIdSet.has(match.userId.toLowerCase());
            return (
              <li
                key={match.userId}
                className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/60 px-3 py-2 text-sm last:border-0"
              >
                <div>
                  <p className="font-medium text-zinc-100">
                    {match.displayName}
                    {match.source === "fleet" ? (
                      <span className="ml-2 text-[10px] font-normal uppercase tracking-wide text-sky-300/80">
                        Fleet
                      </span>
                    ) : null}
                  </p>
                  <p className="font-[family-name:var(--font-mono)] text-xs text-zinc-500">
                    {match.email ?? "No email"} · {match.userId}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={addLoading || onDashboard}
                  onClick={() =>
                    void addApplicant({
                      userId: match.userId,
                      displayName: match.displayName,
                      email: match.email,
                    })
                  }
                  className="shrink-0 rounded-full border border-zinc-600 px-2.5 py-1 text-xs text-zinc-300 transition hover:border-amber-700/70 hover:text-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {onDashboard ? "On dashboard" : "Add"}
                </button>
              </li>
            );
          })}
        </ul>
      ) : showFleetSearchPrompt ? (
        <p className="text-xs text-zinc-500">
          No matches in users.json for this query. Try{" "}
          <button
            type="button"
            onClick={() => void searchFleet()}
            className="text-sky-300/90 underline-offset-2 hover:underline"
          >
            Search Fleet team
          </button>
          {fleetUnavailable ? " (Fleet session unavailable — run npm run fleet:login)" : ""}.
        </p>
      ) : trimmedQuery.length >= 2 &&
        !lookupLoading &&
        !fleetSearchLoading &&
        fleetSearched &&
        matches.length === 0 ? (
        <p className="text-xs text-zinc-500">
          No matches in users.json or Fleet team search for this query.
        </p>
      ) : null}

      {error ? (
        <p className="text-xs text-rose-300" role="alert">
          {error}
        </p>
      ) : null}
      {info ? (
        <p className="text-xs text-emerald-300/90" aria-live="polite">
          {info}
        </p>
      ) : null}
    </div>
  );
}
