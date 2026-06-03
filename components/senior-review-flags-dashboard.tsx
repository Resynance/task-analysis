"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  fleetTaskUrl,
  seniorReviewFlagsSummary,
  seniorReviewWriterStorageKey,
} from "@/lib/senior-review-flags-shared";
import {
  SENIOR_REVIEW_FLEET_COOKIE_STORAGE_KEY,
  type SeniorReviewFlagPerson,
  type SeniorReviewFlagRow,
  type SeniorReviewFlagStatus,
  type SeniorReviewFlagsOffboardingImportSingleResult,
  type SeniorReviewFlagsOffboardingPresence,
  type SeniorReviewFlagsSnapshot,
} from "@/lib/senior-review-flags-types";

type Props = {
  initialSnapshot: SeniorReviewFlagsSnapshot;
  offboardingPresence: SeniorReviewFlagsOffboardingPresence;
};

type RefreshResponse = {
  snapshot?: SeniorReviewFlagsSnapshot;
  summary?: ReturnType<typeof seniorReviewFlagsSummary>;
  savedPath?: string;
  error?: string;
};

type WriterImportState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "imported"; displayName: string }
  | { kind: "already_on_dashboard" }
  | { kind: "not_in_users_json" }
  | { kind: "error"; message: string };

const STATUS_TABS: { id: SeniorReviewFlagStatus; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "confirmed", label: "Confirmed" },
  { id: "dismissed", label: "Dismissed" },
];

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(d);
}

function personLabel(person: { fullName: string | null; email: string | null }): string {
  if (person.fullName && person.email) {
    return `${person.fullName} (${person.email})`;
  }
  return person.fullName ?? person.email ?? "—";
}

function isAuthorOnOffboarding(
  creator: SeniorReviewFlagPerson,
  presence: SeniorReviewFlagsOffboardingPresence,
  importedUserIds: Set<string>,
): boolean {
  const id = creator.id?.trim().toLowerCase();
  if (id) {
    if (importedUserIds.has(id)) return true;
    if (presence.userIds.some((userId) => userId.toLowerCase() === id)) return true;
  }
  const email = creator.email?.trim().toLowerCase();
  if (email && presence.emails.some((row) => row.toLowerCase() === email)) {
    return true;
  }
  return false;
}

export function SeniorReviewFlagsDashboard({
  initialSnapshot,
  offboardingPresence,
}: Props) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [status, setStatus] = useState<SeniorReviewFlagStatus>("pending");
  const [reasonFilter, setReasonFilter] = useState<string>("all");
  const [cookie, setCookie] = useState("");
  const [showCookie, setShowCookie] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastSavedPath, setLastSavedPath] = useState<string | null>(null);
  const [importedUserIds, setImportedUserIds] = useState<Set<string>>(() => new Set());
  const [writerImportState, setWriterImportState] = useState<
    Record<string, WriterImportState>
  >({});

  useEffect(() => {
    const stored =
      sessionStorage.getItem(SENIOR_REVIEW_FLEET_COOKIE_STORAGE_KEY)?.trim() ?? "";
    if (stored) setCookie(stored);
  }, []);

  useEffect(() => {
    const trimmed = cookie.trim();
    if (trimmed) {
      sessionStorage.setItem(SENIOR_REVIEW_FLEET_COOKIE_STORAGE_KEY, trimmed);
    }
  }, [cookie]);

  const summary = useMemo(() => seniorReviewFlagsSummary(snapshot), [snapshot]);

  const bucket = snapshot[status];

  const reasonOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const flag of bucket.flags) {
      counts.set(flag.reason, (counts.get(flag.reason) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([reason, count]) => ({
        reason,
        label: bucket.flags.find((f) => f.reason === reason)?.reasonLabel ?? reason,
        count,
      }));
  }, [bucket.flags]);

  const filteredFlags = useMemo(() => {
    const base =
      reasonFilter === "all"
        ? bucket.flags
        : bucket.flags.filter((f) => f.reason === reasonFilter);

    return base
      .map((flag, index) => ({ flag, index }))
      .sort((a, b) => {
        const aOn = isAuthorOnOffboarding(
          a.flag.task.creator,
          offboardingPresence,
          importedUserIds,
        );
        const bOn = isAuthorOnOffboarding(
          b.flag.task.creator,
          offboardingPresence,
          importedUserIds,
        );
        if (aOn !== bOn) return aOn ? 1 : -1;
        return a.index - b.index;
      })
      .map(({ flag }) => flag);
  }, [bucket.flags, reasonFilter, offboardingPresence, importedUserIds]);

  const importWriterToOffboarding = useCallback(
    async (creator: SeniorReviewFlagPerson) => {
      const writerKey = seniorReviewWriterStorageKey(creator);
      if (!writerKey) {
        setWriterImportState((prev) => ({
          ...prev,
          anonymous: { kind: "error", message: "Author has no Fleet id or email." },
        }));
        return;
      }

      if (
        isAuthorOnOffboarding(creator, offboardingPresence, importedUserIds)
      ) {
        setWriterImportState((prev) => ({
          ...prev,
          [writerKey]: { kind: "already_on_dashboard" },
        }));
        return;
      }

      setWriterImportState((prev) => ({
        ...prev,
        [writerKey]: { kind: "loading" },
      }));

      try {
        const res = await fetch(
          "/api/special-projects/senior-review-flags/import-offboarding",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              creatorId: creator.id ?? undefined,
              email: creator.email ?? undefined,
            }),
          },
        );
        const data = (await res.json()) as {
          result?: SeniorReviewFlagsOffboardingImportSingleResult;
          error?: string;
        };

        if (!res.ok || !data.result) {
          throw new Error(data.error ?? "Import failed.");
        }

        const { result } = data;
        if (result.kind === "imported") {
          setImportedUserIds((prev) => {
            const next = new Set(prev);
            next.add(result.row.userId.toLowerCase());
            return next;
          });
          setWriterImportState((prev) => ({
            ...prev,
            [writerKey]: {
              kind: "imported",
              displayName: result.row.displayName,
            },
          }));
          return;
        }
        if (result.kind === "already_on_dashboard") {
          setImportedUserIds((prev) => {
            const next = new Set(prev);
            next.add(result.row.userId.toLowerCase());
            return next;
          });
          setWriterImportState((prev) => ({
            ...prev,
            [writerKey]: { kind: "already_on_dashboard" },
          }));
          return;
        }
        if (result.kind === "not_in_users_json") {
          setWriterImportState((prev) => ({
            ...prev,
            [writerKey]: { kind: "not_in_users_json" },
          }));
          return;
        }
        if (result.kind === "no_creator_identity") {
          setWriterImportState((prev) => ({
            ...prev,
            [writerKey]: {
              kind: "error",
              message: "Author has no Fleet id or email.",
            },
          }));
          return;
        }
        setWriterImportState((prev) => ({
          ...prev,
          [writerKey]: {
            kind: "error",
            message: "No flags found for this author.",
          },
        }));
      } catch (err) {
        setWriterImportState((prev) => ({
          ...prev,
          [writerKey]: {
            kind: "error",
            message: err instanceof Error ? err.message : "Import failed.",
          },
        }));
      }
    },
    [importedUserIds, offboardingPresence],
  );

  const refresh = useCallback(async () => {
    const trimmed = cookie.trim();
    if (!trimmed) {
      setError("Paste your fleetai.com session cookie first.");
      setShowCookie(true);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/special-projects/senior-review-flags/refresh", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ cookie: trimmed }),
      });
      const data = (await res.json()) as RefreshResponse;
      if (!res.ok) {
        throw new Error(data.error ?? "Refresh failed.");
      }
      if (!data.snapshot) {
        throw new Error("Refresh returned no snapshot.");
      }
      setSnapshot(data.snapshot);
      setLastSavedPath(data.savedPath ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh failed.");
    } finally {
      setLoading(false);
    }
  }, [cookie]);

  return (
    <div className="flex flex-col gap-6">
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/50 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
              Refresh from Fleet
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-zinc-500">
              Loads QA flags from Fleet&apos;s{" "}
              <code className="text-zinc-400">/api/task-flags</code> for all configured
              teams. Paste an updated session cookie when yours expires.
            </p>
            <p className="mt-2 text-xs text-zinc-600">
              Last loaded: {formatWhen(snapshot.fetchedAtIso)}
              {snapshot.source ? ` · ${snapshot.source}` : null}
              {lastSavedPath ? (
                <>
                  {" "}
                  · saved{" "}
                  <code className="text-zinc-500">{lastSavedPath}</code>
                </>
              ) : null}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowCookie((v) => !v)}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:border-zinc-500"
            >
              {showCookie ? "Hide cookie" : "Cookie"}
            </button>
            <button
              type="button"
              onClick={() => void refresh()}
              disabled={loading}
              className="rounded-lg bg-amber-600/90 px-4 py-2 text-sm font-medium text-zinc-950 hover:bg-amber-500 disabled:opacity-50"
            >
              {loading ? "Refreshing…" : "Refresh flags"}
            </button>
          </div>
        </div>

        {showCookie ? (
          <label className="mt-4 block">
            <span className="text-xs uppercase tracking-wide text-zinc-500">
              fleetai.com Cookie header
            </span>
            <textarea
              value={cookie}
              onChange={(e) => setCookie(e.target.value)}
              rows={3}
              spellCheck={false}
              placeholder="Paste the full Cookie value from DevTools → Network → any fleetai.com request"
              className="mt-2 w-full rounded-lg border border-zinc-700 bg-zinc-900/80 px-3 py-2 font-mono text-xs text-zinc-200"
            />
          </label>
        ) : null}

        {error ? (
          <p className="mt-3 text-sm text-red-300" role="alert">
            {error}
          </p>
        ) : null}
      </section>

      <section className="flex flex-wrap gap-3 text-sm">
        {STATUS_TABS.map((tab) => {
          const count = summary[tab.id];
          const active = status === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStatus(tab.id);
                setReasonFilter("all");
              }}
              className={`rounded-full border px-4 py-2 transition ${
                active
                  ? "border-amber-600/80 bg-amber-950/40 text-amber-100"
                  : "border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-200"
              }`}
            >
              {tab.label}{" "}
              <span className="font-mono text-xs opacity-80">({count})</span>
            </button>
          );
        })}
        <span className="self-center text-zinc-600">
          {summary.total} total across statuses
        </span>
      </section>

      {reasonOptions.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-zinc-500">Reason:</span>
          <button
            type="button"
            onClick={() => setReasonFilter("all")}
            className={`rounded-lg border px-3 py-1 ${
              reasonFilter === "all"
                ? "border-amber-700/70 text-amber-100"
                : "border-zinc-800 text-zinc-400"
            }`}
          >
            All ({bucket.flags.length})
          </button>
          {reasonOptions.map((opt) => (
            <button
              key={opt.reason}
              type="button"
              onClick={() => setReasonFilter(opt.reason)}
              className={`rounded-lg border px-3 py-1 ${
                reasonFilter === opt.reason
                  ? "border-amber-700/70 text-amber-100"
                  : "border-zinc-800 text-zinc-400"
              }`}
            >
              {opt.label} ({opt.count})
            </button>
          ))}
        </div>
      ) : null}

      <FlagsTable
        flags={filteredFlags}
        status={status}
        offboardingPresence={offboardingPresence}
        importedUserIds={importedUserIds}
        writerImportState={writerImportState}
        onImportWriter={importWriterToOffboarding}
        emptyMessage={
          reasonFilter === "all"
            ? `No ${status} QA flags in the current snapshot.`
            : "No flags match this reason filter."
        }
      />
    </div>
  );
}

function AuthorImportAction(props: {
  creator: SeniorReviewFlagPerson;
  offboardingPresence: SeniorReviewFlagsOffboardingPresence;
  importedUserIds: Set<string>;
  writerImportState: Record<string, WriterImportState>;
  onImportWriter: (creator: SeniorReviewFlagPerson) => void;
}) {
  const writerKey = seniorReviewWriterStorageKey(props.creator);
  const state = writerKey ? props.writerImportState[writerKey] : undefined;

  if (
    isAuthorOnOffboarding(
      props.creator,
      props.offboardingPresence,
      props.importedUserIds,
    ) ||
    state?.kind === "already_on_dashboard" ||
    state?.kind === "imported"
  ) {
    return (
      <div className="mt-2 space-y-1 text-xs">
        <span className="text-emerald-400/90">
          {state?.kind === "imported" ? "Added to offboarding" : "On offboarding"}
        </span>
        <Link
          href="/special-projects/offboarding-review"
          className="block text-amber-200/80 hover:underline"
        >
          Open dashboard →
        </Link>
      </div>
    );
  }

  if (state?.kind === "loading") {
    return <p className="mt-2 text-xs text-zinc-500">Adding…</p>;
  }

  if (state?.kind === "not_in_users_json") {
    return (
      <p className="mt-2 text-xs text-amber-300/80" title="Not in users/users.json">
        Not in users.json
      </p>
    );
  }

  if (state?.kind === "error") {
    return (
      <div className="mt-2 space-y-1">
        <p className="text-xs text-red-300">{state.message}</p>
        <button
          type="button"
          onClick={() => props.onImportWriter(props.creator)}
          className="text-xs text-amber-200/80 hover:underline"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!writerKey) {
    return (
      <p className="mt-2 text-xs text-zinc-600">No Fleet id or email for import</p>
    );
  }

  return (
    <button
      type="button"
      onClick={() => props.onImportWriter(props.creator)}
      className="mt-2 rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:border-amber-700/70 hover:text-amber-100"
    >
      → Offboarding
    </button>
  );
}

function FlagsTable(props: {
  flags: SeniorReviewFlagRow[];
  status: SeniorReviewFlagStatus;
  offboardingPresence: SeniorReviewFlagsOffboardingPresence;
  importedUserIds: Set<string>;
  writerImportState: Record<string, WriterImportState>;
  onImportWriter: (creator: SeniorReviewFlagPerson) => void;
  emptyMessage: string;
}) {
  const showResolution = props.status !== "pending";

  return (
    <div className="overflow-x-auto rounded-2xl border border-zinc-800/90 bg-zinc-950/50">
      <table className="w-full min-w-[960px] border-collapse text-left text-sm">
        <thead>
          <tr className="border-b border-zinc-800/90 text-xs uppercase tracking-wide text-zinc-500">
            <th className="px-4 py-3 font-medium">Created</th>
            <th className="px-4 py-3 font-medium">Reason</th>
            <th className="px-4 py-3 font-medium">Note</th>
            <th className="px-4 py-3 font-medium">Task</th>
            <th className="px-4 py-3 font-medium">Author</th>
            <th className="px-4 py-3 font-medium">Project</th>
            <th className="px-4 py-3 font-medium">Lifecycle</th>
            <th className="px-4 py-3 font-medium">Flagger</th>
            {showResolution ? (
              <>
                <th className="px-4 py-3 font-medium">Resolution</th>
                <th className="px-4 py-3 font-medium">Resolved</th>
              </>
            ) : null}
          </tr>
        </thead>
        <tbody>
          {props.flags.length === 0 ? (
            <tr>
              <td
                colSpan={showResolution ? 10 : 8}
                className="px-4 py-10 text-center text-zinc-500"
              >
                {props.emptyMessage}
              </td>
            </tr>
          ) : (
            props.flags.map((flag) => (
              <tr
                key={flag.id}
                className="border-b border-zinc-800/50 align-top hover:bg-zinc-900/40"
              >
                <td className="whitespace-nowrap px-4 py-3 text-zinc-400">
                  {formatWhen(flag.createdAtIso)}
                </td>
                <td className="px-4 py-3 text-zinc-200">{flag.reasonLabel}</td>
                <td className="max-w-xs px-4 py-3 text-zinc-400">
                  {flag.note ? (
                    <span className="line-clamp-4 whitespace-pre-wrap">{flag.note}</span>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-4 py-3">
                  <a
                    href={fleetTaskUrl(flag.task.key, flag.task.id)}
                    target="_blank"
                    rel="noreferrer"
                    className="font-mono text-xs text-amber-200/90 hover:underline"
                  >
                    {flag.task.key ?? flag.task.id.slice(0, 8)}
                  </a>
                  {flag.task.envKey ? (
                    <div className="mt-1 text-xs text-zinc-600">{flag.task.envKey}</div>
                  ) : null}
                  {flag.task.promptPreview ? (
                    <p className="mt-2 line-clamp-3 text-xs text-zinc-500">
                      {flag.task.promptPreview}
                    </p>
                  ) : null}
                </td>
                <td className="px-4 py-3 text-zinc-300">
                  {personLabel(flag.task.creator)}
                  <AuthorImportAction
                    creator={flag.task.creator}
                    offboardingPresence={props.offboardingPresence}
                    importedUserIds={props.importedUserIds}
                    writerImportState={props.writerImportState}
                    onImportWriter={props.onImportWriter}
                  />
                </td>
                <td className="px-4 py-3 text-zinc-400">
                  {flag.task.projectName ?? "—"}
                </td>
                <td className="px-4 py-3 text-zinc-400">
                  {flag.task.lifecycleStatus ?? "—"}
                </td>
                <td className="px-4 py-3 text-zinc-400">
                  {personLabel(flag.flagger)}
                </td>
                {showResolution ? (
                  <>
                    <td className="px-4 py-3 text-zinc-300">
                      {flag.resolution ?? "—"}
                      {flag.resolutionNote ? (
                        <p className="mt-1 line-clamp-3 text-xs text-zinc-500">
                          {flag.resolutionNote}
                        </p>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-zinc-400">
                      {formatWhen(flag.resolvedAtIso)}
                      {flag.resolver ? (
                        <div className="mt-1 text-xs">{personLabel(flag.resolver)}</div>
                      ) : null}
                    </td>
                  </>
                ) : null}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
