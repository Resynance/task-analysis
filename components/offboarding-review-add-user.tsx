"use client";

import { useEffect, useMemo, useState } from "react";
import { parseFleetExpertProfileUrl } from "@/lib/fleet-expert-profile-url";
import { OFFBOARDING_FLEET_COOKIE_STORAGE_KEY } from "@/lib/offboarding-review-fleet-cookie";
import type {
  OffboardingReviewDashboardVariant,
  OffboardingReviewPerson,
  OffboardingReviewUserLookupMatch,
} from "@/lib/offboarding-review-shared";

type Props = {
  roster: OffboardingReviewDashboardVariant;
  existingUserIds: string[];
  onUserAdded: (person: OffboardingReviewPerson) => void;
};

export function OffboardingReviewAddUser({ roster, existingUserIds, onUserAdded }: Props) {
  const [query, setQuery] = useState("");
  const [profileUrl, setProfileUrl] = useState("");
  const [cookie, setCookie] = useState("");
  const [matches, setMatches] = useState<OffboardingReviewUserLookupMatch[]>([]);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [addLoading, setAddLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const isTaskWriters = roster === "task_writers";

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
    try {
      const saved = sessionStorage.getItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY);
      if (saved) setCookie(saved);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    if (trimmedQuery.length < 2) {
      setMatches([]);
      setLookupLoading(false);
      return;
    }

    const controller = new AbortController();
    setLookupLoading(true);
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const params = new URLSearchParams({ q: trimmedQuery });
          const res = await fetch(
            `/api/special-projects/offboarding-review/user-lookup?${params.toString()}`,
            { signal: controller.signal, cache: "no-store" },
          );
          const data = (await res.json()) as {
            matches?: OffboardingReviewUserLookupMatch[];
            error?: string;
          };
          if (!res.ok) {
            throw new Error(data.error ?? `Lookup failed (${res.status})`);
          }
          setMatches(data.matches ?? []);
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

  async function addUser(input: {
    userId?: string;
    query?: string;
    profileUrl?: string;
  }): Promise<void> {
    setAddLoading(true);
    setError("");
    setInfo("");
    try {
      const trimmedCookie = cookie.trim();
      if (input.profileUrl && !trimmedCookie) {
        throw new Error("Paste your fleetai.com session cookie first.");
      }
      if (trimmedCookie) {
        try {
          sessionStorage.setItem(OFFBOARDING_FLEET_COOKIE_STORAGE_KEY, trimmedCookie);
        } catch {
          /* ignore */
        }
      }

      const res = await fetch("/api/special-projects/offboarding-review/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: input.userId,
          query: input.query,
          profileUrl: input.profileUrl,
          cookie: input.profileUrl ? trimmedCookie : undefined,
          roster,
        }),
      });
      const data = (await res.json()) as {
        person?: OffboardingReviewPerson;
        alreadyOnDashboard?: boolean;
        matches?: OffboardingReviewUserLookupMatch[];
        error?: string;
      };

      if (res.status === 409 && data.matches?.length) {
        setMatches(data.matches);
        setError(data.error ?? "Multiple users match — pick one below.");
        return;
      }

      if (!res.ok || !data.person) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }

      onUserAdded(data.person);
      setQuery("");
      setProfileUrl("");
      setMatches([]);
      setInfo(
        data.alreadyOnDashboard
          ? `${data.person.matchedDisplayName ?? data.person.csvName} is already on the dashboard.`
          : `Added ${data.person.matchedDisplayName ?? data.person.csvName}.`,
      );
    } catch (addError) {
      setError(addError instanceof Error ? addError.message : "Failed to add user");
    } finally {
      setAddLoading(false);
    }
  }

  return (
    <div className="flex flex-col gap-2 border-b border-zinc-800/80 px-4 py-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-[min(100%,14rem)] flex-1 flex-col gap-1 text-sm text-zinc-500">
          <span>Add user by name or email</span>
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
                if (trimmedQuery) void addUser({ query: trimmedQuery });
              }
            }}
            placeholder="Search users.json…"
            autoComplete="off"
            disabled={addLoading}
            className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-sm text-zinc-200 placeholder:text-zinc-600 focus:border-amber-700/80 focus:outline-none disabled:opacity-50"
          />
        </label>
        <button
          type="button"
          disabled={addLoading || trimmedQuery.length === 0}
          onClick={() => void addUser({ query: trimmedQuery })}
          className="rounded-lg border border-amber-800/80 bg-amber-950/40 px-3 py-1.5 text-sm font-medium text-amber-100 transition hover:bg-amber-950/70 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {addLoading ? "Adding…" : "Add user"}
        </button>
      </div>

      {isTaskWriters ? (
        <div className="space-y-2">
          <label className="flex flex-col gap-1 text-sm text-zinc-500">
            <span>Fleet session cookie</span>
            <textarea
              value={cookie}
              onChange={(e) => {
                setCookie(e.target.value);
                setError("");
                setInfo("");
              }}
              rows={2}
              placeholder="Paste fleetai.com Cookie header from DevTools…"
              autoComplete="off"
              disabled={addLoading}
              className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 font-[family-name:var(--font-mono)] text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-amber-700/80 focus:outline-none disabled:opacity-50"
            />
          </label>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-[min(100%,14rem)] flex-1 flex-col gap-1 text-sm text-zinc-500">
              <span>Add user by Fleet expert profile URL</span>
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
                    if (parsedProfileUrl && cookie.trim()) {
                      void addUser({ profileUrl: trimmedProfileUrl });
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
              disabled={addLoading || !parsedProfileUrl || !cookie.trim()}
              onClick={() => void addUser({ profileUrl: trimmedProfileUrl })}
              className="rounded-lg border border-amber-800/80 bg-amber-950/40 px-3 py-1.5 text-sm font-medium text-amber-100 transition hover:bg-amber-950/70 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {addLoading ? "Adding…" : "Add from URL"}
            </button>
          </div>
        </div>
      ) : null}

      {isTaskWriters && trimmedProfileUrl && !parsedProfileUrl ? (
        <p className="text-xs text-rose-300/90">
          Paste a Fleet expert profile URL (…/dashboard/data/experts/&lt;user-id&gt;) or a user
          UUID.
        </p>
      ) : null}

      {isTaskWriters && parsedProfileUrl ? (
        <p className="font-[family-name:var(--font-mono)] text-xs text-zinc-500">
          Fleet user id: {parsedProfileUrl.userId}
          {existingIdSet.has(parsedProfileUrl.userId) ? " · already on dashboard" : ""}
        </p>
      ) : null}

      {lookupLoading ? (
        <p className="text-xs text-zinc-500">Searching…</p>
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
                  <p className="font-medium text-zinc-100">{match.displayName}</p>
                  <p className="font-[family-name:var(--font-mono)] text-xs text-zinc-500">
                    {match.email ?? "No email"} · {match.userId}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={addLoading || onDashboard}
                  onClick={() => void addUser({ userId: match.userId })}
                  className="shrink-0 rounded-full border border-zinc-600 px-2.5 py-1 text-xs text-zinc-300 transition hover:border-amber-700/70 hover:text-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {onDashboard ? "On dashboard" : "Add"}
                </button>
              </li>
            );
          })}
        </ul>
      ) : trimmedQuery.length >= 2 && !lookupLoading ? (
        <p className="text-xs text-zinc-500">No matches in users.json for this search.</p>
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
