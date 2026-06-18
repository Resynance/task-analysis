"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FleetSessionStatusBanner } from "@/components/fleet-session-status-banner";
import { offboardingReviewActivePath } from "@/lib/offboarding-review-dashboard-paths";
import {
  fleetTaskUrl,
  attachFleetFeedbackCountsToFlaggers,
  collectSeniorReviewFlagFlaggers,
  collectSeniorReviewFlagWriters,
  defaultSeniorReviewFlagFlaggerSortDirection,
  seniorReviewFlagsSummary,
  seniorReviewWriterStorageKey,
  sortSeniorReviewFlagFlaggers,
} from "@/lib/senior-review-flags-shared";
import {
  type SeniorReviewFlagPerson,
  type SeniorReviewFlagRow,
  type SeniorReviewFlagStatus,
  type SeniorReviewFlagFleetFeedbackCache,
  type SeniorReviewFlagFlaggerSortColumn,
  type SeniorReviewFlagSortDirection,
  type SeniorReviewFlagsOffboardingImportResult,
  type SeniorReviewFlagsOffboardingImportSingleResult,
  type SeniorReviewFlagsOffboardingPresence,
  type SeniorReviewFlagsOffboardingPresenceSlice,
  type SeniorReviewFlagsOffboardingRoster,
  type SeniorReviewFlagsOffboardingTasksFetch,
  type SeniorReviewFlagsSnapshot,
} from "@/lib/senior-review-flags-types";

type Props = {
  initialSnapshot: SeniorReviewFlagsSnapshot;
  offboardingPresence: SeniorReviewFlagsOffboardingPresence;
  fleetFeedbackByUserId: Record<string, SeniorReviewFlagFleetFeedbackCache>;
};

type RefreshResponse = {
  snapshot?: SeniorReviewFlagsSnapshot;
  summary?: ReturnType<typeof seniorReviewFlagsSummary>;
  savedPath?: string;
  error?: string;
};

type PersonImportState =
  | { kind: "idle" }
  | { kind: "loading"; roster: SeniorReviewFlagsOffboardingRoster }
  | {
      kind: "imported";
      displayName: string;
      roster: SeniorReviewFlagsOffboardingRoster;
      tasksFetch?: SeniorReviewFlagsOffboardingTasksFetch | null;
    }
  | { kind: "already_on_dashboard"; roster: SeniorReviewFlagsOffboardingRoster }
  | { kind: "not_in_users_json" }
  | { kind: "error"; message: string };

type BulkImportState =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "done"; result: SeniorReviewFlagsOffboardingImportResult }
  | { kind: "error"; message: string };

const BULK_IMPORT_STATUSES: SeniorReviewFlagStatus[] = ["pending"];

function formatTasksFetchSummary(
  tasksFetch: SeniorReviewFlagsOffboardingTasksFetch | null | undefined,
): string | null {
  if (!tasksFetch) return null;
  if (!tasksFetch.ok) {
    return `Tasks not fetched: ${tasksFetch.error}`;
  }
  const parts = [tasksFetch.ingestMessage];
  if (tasksFetch.missingCount > 0) {
    parts.push(`${tasksFetch.missingCount} missing locally`);
  }
  if (tasksFetch.expertTaskStatsError) {
    parts.push("profile stats unavailable");
  }
  return parts.join(" · ");
}

type ImportedByRoster = Record<
  SeniorReviewFlagsOffboardingRoster,
  Set<string>
>;

function emptyImportedByRoster(): ImportedByRoster {
  return { task_writers: new Set(), qa_feedback: new Set() };
}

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

function FlaggerSortHeader({
  label,
  column,
  align = "left",
  activeColumn,
  direction,
  onSort,
}: {
  label: string;
  column: SeniorReviewFlagFlaggerSortColumn;
  align?: "left" | "right";
  activeColumn: SeniorReviewFlagFlaggerSortColumn;
  direction: SeniorReviewFlagSortDirection;
  onSort: (column: SeniorReviewFlagFlaggerSortColumn) => void;
}) {
  const active = column === activeColumn;
  return (
    <th className={`px-4 py-3 font-medium ${align === "right" ? "text-right" : ""}`}>
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`inline-flex items-center gap-1 transition hover:text-zinc-300 ${
          align === "right" ? "w-full justify-end" : ""
        } ${active ? "text-zinc-300" : "text-zinc-500"}`}
        aria-sort={active ? (direction === "asc" ? "ascending" : "descending") : "none"}
      >
        <span>{label}</span>
        <span className="font-mono text-[10px] text-zinc-400" aria-hidden>
          {active ? (direction === "asc" ? "↑" : "↓") : "↕"}
        </span>
      </button>
    </th>
  );
}

function isPersonOnOffboardingRoster(
  person: SeniorReviewFlagPerson,
  slice: SeniorReviewFlagsOffboardingPresenceSlice,
  importedUserIds: Set<string>,
): boolean {
  const id = person.id?.trim().toLowerCase();
  if (id) {
    if (importedUserIds.has(id)) return true;
    if (slice.userIds.some((userId) => userId.toLowerCase() === id)) return true;
  }
  const email = person.email?.trim().toLowerCase();
  if (email && slice.emails.some((row) => row.toLowerCase() === email)) {
    return true;
  }
  return false;
}

function isPersonOnAnyOffboardingRoster(
  person: SeniorReviewFlagPerson,
  presence: SeniorReviewFlagsOffboardingPresence,
  importedByRoster: ImportedByRoster,
): boolean {
  return (
    isPersonOnOffboardingRoster(person, presence.task_writers, importedByRoster.task_writers) ||
    isPersonOnOffboardingRoster(person, presence.qa_feedback, importedByRoster.qa_feedback)
  );
}

function importStateKey(
  person: SeniorReviewFlagPerson,
  roster: SeniorReviewFlagsOffboardingRoster,
): string | null {
  const base = seniorReviewWriterStorageKey(person);
  return base ? `${roster}:${base}` : null;
}

export function SeniorReviewFlagsDashboard({
  initialSnapshot,
  offboardingPresence,
  fleetFeedbackByUserId: initialFleetFeedbackByUserId,
}: Props) {
  const [snapshot, setSnapshot] = useState(initialSnapshot);
  const [fleetFeedbackByUserId, setFleetFeedbackByUserId] = useState(
    initialFleetFeedbackByUserId,
  );
  const [status, setStatus] = useState<SeniorReviewFlagStatus>("pending");
  const [reasonFilter, setReasonFilter] = useState<string>("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [lastSavedPath, setLastSavedPath] = useState<string | null>(null);
  const [importedByRoster, setImportedByRoster] =
    useState<ImportedByRoster>(emptyImportedByRoster);
  const [personImportState, setPersonImportState] = useState<
    Record<string, PersonImportState>
  >({});
  const [bulkImportState, setBulkImportState] = useState<BulkImportState>({
    kind: "idle",
  });
  const [feedbackFetchPending, setFeedbackFetchPending] = useState(false);
  const [feedbackFetchError, setFeedbackFetchError] = useState("");
  const [feedbackFetchNotice, setFeedbackFetchNotice] = useState("");
  const [flaggerSortColumn, setFlaggerSortColumn] =
    useState<SeniorReviewFlagFlaggerSortColumn>("flagCount");
  const [flaggerSortDirection, setFlaggerSortDirection] =
    useState<SeniorReviewFlagSortDirection>("desc");

  const summary = useMemo(() => seniorReviewFlagsSummary(snapshot), [snapshot]);

  const flaggers = useMemo(() => {
    return attachFleetFeedbackCountsToFlaggers(
      collectSeniorReviewFlagFlaggers(snapshot),
      fleetFeedbackByUserId,
    );
  }, [snapshot, fleetFeedbackByUserId]);

  const sortedFlaggers = useMemo(
    () => sortSeniorReviewFlagFlaggers(flaggers, flaggerSortColumn, flaggerSortDirection),
    [flaggers, flaggerSortColumn, flaggerSortDirection],
  );

  const toggleFlaggerSort = useCallback((column: SeniorReviewFlagFlaggerSortColumn) => {
    if (column === flaggerSortColumn) {
      setFlaggerSortDirection((currentDirection) =>
        currentDirection === "asc" ? "desc" : "asc",
      );
      return;
    }
    setFlaggerSortColumn(column);
    setFlaggerSortDirection(defaultSeniorReviewFlagFlaggerSortDirection(column));
  }, [flaggerSortColumn]);

  const flaggersMissingFeedback = useMemo(
    () =>
      flaggers.filter(
        (row) => row.flaggerId && row.feedbackCount == null,
      ).length,
    [flaggers],
  );

  const fetchFlaggerFeedback = useCallback(async (mode: "counts" | "full") => {
    setFeedbackFetchPending(true);
    setFeedbackFetchError("");
    setFeedbackFetchNotice("");
    try {
      const res = await fetch(
        "/api/special-projects/senior-review-flags/fetch-flagger-feedback",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ mode }),
        },
      );
      const data = (await res.json()) as {
        fleetFeedbackByUserId?: Record<string, SeniorReviewFlagFleetFeedbackCache>;
        countRefreshed?: number;
        fullFetched?: number;
        failures?: Array<{ userId: string; displayName: string | null; error: string }>;
        error?: string;
      };
      if (!res.ok || !data.fleetFeedbackByUserId) {
        throw new Error(data.error ?? "Fleet feedback fetch failed.");
      }
      setFleetFeedbackByUserId(data.fleetFeedbackByUserId);
      const failureCount = data.failures?.length ?? 0;
      const countRefreshed = data.countRefreshed ?? 0;
      const fullFetched = data.fullFetched ?? 0;
      const parts: string[] = [];
      if (countRefreshed > 0) {
        parts.push(
          `Refreshed review counts for ${countRefreshed} flagger${countRefreshed === 1 ? "" : "s"}`,
        );
      }
      if (fullFetched > 0) {
        parts.push(
          `Downloaded full feedback for ${fullFetched} flagger${fullFetched === 1 ? "" : "s"}`,
        );
      }
      setFeedbackFetchNotice(parts.join(" · ") || "Fleet feedback counts updated.");
      if (failureCount > 0 && data.failures) {
        setFeedbackFetchError(
          data.failures
            .slice(0, 3)
            .map((row) => `${row.displayName ?? row.userId}: ${row.error}`)
            .join(" · ") + (failureCount > 3 ? " · …" : ""),
        );
      }
    } catch (fetchError) {
      setFeedbackFetchError(
        fetchError instanceof Error ? fetchError.message : "Fleet feedback fetch failed.",
      );
    } finally {
      setFeedbackFetchPending(false);
    }
  }, []);

  const autoRefreshCountsStarted = useRef(false);
  useEffect(() => {
    if (autoRefreshCountsStarted.current || flaggers.length === 0) return;
    autoRefreshCountsStarted.current = true;
    void fetchFlaggerFeedback("counts");
  }, [fetchFlaggerFeedback, flaggers.length]);

  const aiFlaggedWriters = useMemo(
    () =>
      collectSeniorReviewFlagWriters(snapshot, BULK_IMPORT_STATUSES, {
        reasons: ["ai_generated"],
      }),
    [snapshot],
  );

  const aiWritersEligibleForImport = useMemo(
    () =>
      aiFlaggedWriters.filter(
        (writer) =>
          !isPersonOnOffboardingRoster(
            { id: writer.creatorId, email: writer.email },
            offboardingPresence.task_writers,
            importedByRoster.task_writers,
          ),
      ),
    [aiFlaggedWriters, offboardingPresence.task_writers, importedByRoster.task_writers],
  );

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
        const aOn = isPersonOnAnyOffboardingRoster(
          a.flag.task.creator,
          offboardingPresence,
          importedByRoster,
        );
        const bOn = isPersonOnAnyOffboardingRoster(
          b.flag.task.creator,
          offboardingPresence,
          importedByRoster,
        );
        if (aOn !== bOn) return aOn ? 1 : -1;
        return a.index - b.index;
      })
      .map(({ flag }) => flag);
  }, [bucket.flags, reasonFilter, offboardingPresence, importedByRoster]);

  const importPersonToOffboarding = useCallback(
    async (
      person: SeniorReviewFlagPerson,
      roster: SeniorReviewFlagsOffboardingRoster,
      roleLabel: string,
    ) => {
      const stateKey = importStateKey(person, roster);
      if (!stateKey) {
        setPersonImportState((prev) => ({
          ...prev,
          [`${roster}:anonymous`]: {
            kind: "error",
            message: "No Fleet id or email.",
          },
        }));
        return;
      }

      const slice = offboardingPresence[roster];
      if (
        isPersonOnOffboardingRoster(person, slice, importedByRoster[roster])
      ) {
        setPersonImportState((prev) => ({
          ...prev,
          [stateKey]: { kind: "already_on_dashboard", roster },
        }));
        return;
      }

      setPersonImportState((prev) => ({
        ...prev,
        [stateKey]: { kind: "loading", roster },
      }));

      try {
        const res = await fetch(
          "/api/special-projects/senior-review-flags/import-offboarding",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              creatorId: person.id ?? undefined,
              email: person.email ?? undefined,
              roster,
              roleLabel,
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
        if (result.kind === "imported" || result.kind === "already_on_dashboard") {
          setImportedByRoster((prev) => {
            const next = { ...prev };
            next[result.roster] = new Set(prev[result.roster]);
            next[result.roster].add(result.row.userId.toLowerCase());
            return next;
          });
          setPersonImportState((prev) => ({
            ...prev,
            [stateKey]:
              result.kind === "imported"
                ? {
                    kind: "imported",
                    displayName: result.row.displayName,
                    roster: result.roster,
                    tasksFetch: result.tasksFetch ?? null,
                  }
                : { kind: "already_on_dashboard", roster: result.roster },
          }));
          return;
        }
        if (result.kind === "not_in_users_json") {
          setPersonImportState((prev) => ({
            ...prev,
            [stateKey]: { kind: "not_in_users_json" },
          }));
          return;
        }
        if (result.kind === "no_creator_identity") {
          setPersonImportState((prev) => ({
            ...prev,
            [stateKey]: {
              kind: "error",
              message: "No Fleet id or email.",
            },
          }));
        }
      } catch (err) {
        setPersonImportState((prev) => ({
          ...prev,
          [stateKey]: {
            kind: "error",
            message: err instanceof Error ? err.message : "Import failed.",
          },
        }));
      }
    },
    [importedByRoster, offboardingPresence],
  );

  const importAllAiFlaggedWriters = useCallback(async () => {
    setBulkImportState({ kind: "loading" });
    try {
      const res = await fetch(
        "/api/special-projects/senior-review-flags/import-offboarding/bulk",
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            roster: "task_writers",
            reasons: ["ai_generated"],
            statuses: BULK_IMPORT_STATUSES,
          }),
        },
      );
      const data = (await res.json()) as {
        result?: SeniorReviewFlagsOffboardingImportResult;
        error?: string;
      };
      if (!res.ok || !data.result) {
        throw new Error(data.error ?? "Bulk import failed.");
      }

      setImportedByRoster((prev) => {
        const next = { ...prev };
        next.task_writers = new Set(prev.task_writers);
        for (const row of [
          ...data.result!.imported,
          ...data.result!.alreadyOnDashboard,
        ]) {
          next.task_writers.add(row.userId.toLowerCase());
        }
        return next;
      });
      setBulkImportState({ kind: "done", result: data.result });
    } catch (err) {
      setBulkImportState({
        kind: "error",
        message: err instanceof Error ? err.message : "Bulk import failed.",
      });
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/special-projects/senior-review-flags/refresh", {
        method: "POST",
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
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <FleetSessionStatusBanner />
      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/50 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
              Refresh from Fleet
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-zinc-500">
              Loads QA flags from Fleet&apos;s{" "}
              <code className="text-zinc-400">/api/task-flags</code> for all configured
              teams using the server session saved via{" "}
              <code className="text-zinc-400">npm run fleet:login</code>.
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
              onClick={() => void refresh()}
              disabled={loading}
              className="rounded-lg bg-amber-600/90 px-4 py-2 text-sm font-medium text-zinc-950 hover:bg-amber-500 disabled:opacity-50"
            >
              {loading ? "Refreshing…" : "Refresh flags"}
            </button>
          </div>
        </div>

        {error ? (
          <p className="mt-3 text-sm text-red-300" role="alert">
            {error}
          </p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/50 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
              QA flaggers
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-zinc-500">
              Everyone who has filed at least one senior review flag (pending, confirmed, or
              dismissed), with total flags and Fleet QA reviews completed (matches expert profile
              QA Stats).
            </p>
            <p className="mt-2 text-xs text-zinc-600">
              {flaggers.length} flagger{flaggers.length === 1 ? "" : "s"} · snapshot from{" "}
              {formatWhen(snapshot.fetchedAtIso)}
              {flaggersMissingFeedback > 0
                ? ` · ${flaggersMissingFeedback} without review counts loaded yet`
                : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={feedbackFetchPending || flaggers.length === 0}
              onClick={() => void fetchFlaggerFeedback("counts")}
              className="rounded-lg border border-sky-800/70 bg-sky-950/30 px-3 py-2 text-xs font-medium text-sky-100 transition hover:bg-sky-950/50 disabled:opacity-50"
            >
              {feedbackFetchPending ? "Refreshing review counts…" : "Refresh review counts"}
            </button>
            <button
              type="button"
              disabled={feedbackFetchPending || flaggers.length === 0}
              onClick={() => void fetchFlaggerFeedback("full")}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-xs text-zinc-400 transition hover:border-zinc-600 hover:text-zinc-200 disabled:opacity-50"
            >
              Re-fetch all feedback
            </button>
          </div>
        </div>

        <div className="mt-4 overflow-x-auto rounded-xl border border-zinc-800/80">
          <table className="w-full min-w-[720px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-zinc-800/90 text-xs uppercase tracking-wide text-zinc-500">
                <FlaggerSortHeader
                  label="Flagger"
                  column="flagger"
                  activeColumn={flaggerSortColumn}
                  direction={flaggerSortDirection}
                  onSort={toggleFlaggerSort}
                />
                <FlaggerSortHeader
                  label="Flags"
                  column="flagCount"
                  align="right"
                  activeColumn={flaggerSortColumn}
                  direction={flaggerSortDirection}
                  onSort={toggleFlaggerSort}
                />
                <FlaggerSortHeader
                  label="Pending"
                  column="pendingCount"
                  align="right"
                  activeColumn={flaggerSortColumn}
                  direction={flaggerSortDirection}
                  onSort={toggleFlaggerSort}
                />
                <FlaggerSortHeader
                  label="Confirmed"
                  column="confirmedCount"
                  align="right"
                  activeColumn={flaggerSortColumn}
                  direction={flaggerSortDirection}
                  onSort={toggleFlaggerSort}
                />
                <FlaggerSortHeader
                  label="Dismissed"
                  column="dismissedCount"
                  align="right"
                  activeColumn={flaggerSortColumn}
                  direction={flaggerSortDirection}
                  onSort={toggleFlaggerSort}
                />
                <FlaggerSortHeader
                  label="Reviews"
                  column="feedbackCount"
                  align="right"
                  activeColumn={flaggerSortColumn}
                  direction={flaggerSortDirection}
                  onSort={toggleFlaggerSort}
                />
                <FlaggerSortHeader
                  label="Flag rate"
                  column="flagRatePercent"
                  align="right"
                  activeColumn={flaggerSortColumn}
                  direction={flaggerSortDirection}
                  onSort={toggleFlaggerSort}
                />
              </tr>
            </thead>
            <tbody>
              {sortedFlaggers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-zinc-500">
                    No flaggers in the current snapshot.
                  </td>
                </tr>
              ) : (
                sortedFlaggers.map((flagger) => (
                  <tr
                    key={`${flagger.flaggerId ?? "unknown"}-${flagger.email ?? flagger.fullName ?? "row"}`}
                    className="border-b border-zinc-800/50 hover:bg-zinc-900/40"
                  >
                    <td className="px-4 py-3 text-zinc-200">
                      {personLabel({
                        fullName: flagger.fullName,
                        email: flagger.email,
                      })}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-100">
                      {flagger.flagCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-400">
                      {flagger.pendingCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-400">
                      {flagger.confirmedCount}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-zinc-400">
                      {flagger.dismissedCount}
                    </td>
                    <td
                      className="px-4 py-3 text-right font-mono text-zinc-300"
                      title={
                        flagger.feedbackFetchedAtIso
                          ? `Fleet reviews completed · fetched ${formatWhen(flagger.feedbackFetchedAtIso)}`
                          : "Fleet review count not loaded yet"
                      }
                    >
                      {flagger.feedbackCount ?? "—"}
                    </td>
                    <td
                      className="px-4 py-3 text-right font-mono text-zinc-300"
                      title={
                        flagger.flagRatePercent != null
                          ? `${flagger.flagCount} flags ÷ ${flagger.feedbackCount} Fleet reviews`
                          : flagger.feedbackCount === 0
                            ? "No Fleet reviews on record"
                            : "Refresh review counts to compute flag rate"
                      }
                    >
                      {flagger.flagRatePercent != null ? `${flagger.flagRatePercent}%` : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {feedbackFetchNotice ? (
          <p className="mt-3 text-sm text-emerald-300/90">{feedbackFetchNotice}</p>
        ) : null}
        {feedbackFetchError ? (
          <p className="mt-2 text-sm text-rose-300" role="alert">
            {feedbackFetchError}
          </p>
        ) : null}
        <p className="mt-2 text-xs text-zinc-600">
          Feedback counts come from Fleet via Get my feedback (
          <code className="text-zinc-500">projects/offboarding-review/fleet-feedback/</code>
          ). Requires Fleet login.
        </p>
      </section>

      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/50 p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wide text-zinc-400">
              Bulk import to offboarding
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-zinc-500">
              Import every flagged task author with a pending{" "}
              <span className="text-zinc-400">AI generated</span> flag onto the
              Writers offboarding dashboard.
            </p>
            <p className="mt-2 text-xs text-zinc-600">
              {aiFlaggedWriters.length} AI-flagged author
              {aiFlaggedWriters.length === 1 ? "" : "s"} in snapshot ·{" "}
              {aiWritersEligibleForImport.length} not yet on Writers
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={offboardingReviewActivePath("task_writers")}
              className="rounded-lg border border-zinc-700 px-3 py-2 text-sm text-zinc-300 hover:border-zinc-500 hover:text-zinc-100"
            >
              Open Writers dashboard
            </Link>
            <button
              type="button"
              onClick={() => void importAllAiFlaggedWriters()}
              disabled={
                bulkImportState.kind === "loading" ||
                aiWritersEligibleForImport.length === 0
              }
              className="rounded-lg bg-emerald-700/90 px-4 py-2 text-sm font-medium text-zinc-50 hover:bg-emerald-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {bulkImportState.kind === "loading"
                ? "Importing…"
                : `Import ${aiWritersEligibleForImport.length} AI-flagged writer${
                    aiWritersEligibleForImport.length === 1 ? "" : "s"
                  }`}
            </button>
          </div>
        </div>

        {bulkImportState.kind === "done" ? (
          <p className="mt-3 text-sm text-emerald-300/90">
            Imported {bulkImportState.result.imported.length}
            {bulkImportState.result.imported.length === 1 ? " writer" : " writers"}
            {bulkImportState.result.alreadyOnDashboard.length > 0
              ? ` · ${bulkImportState.result.alreadyOnDashboard.length} already on Writers`
              : ""}
            {bulkImportState.result.skipped.length > 0
              ? ` · ${bulkImportState.result.skipped.length} skipped (not in users.json/Fleet or no Fleet id)`
              : ""}
          </p>
        ) : null}

        {bulkImportState.kind === "error" ? (
          <p className="mt-3 text-sm text-red-300" role="alert">
            {bulkImportState.message}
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

      <p className="max-w-3xl text-xs text-zinc-500">
        Offboarding rosters: {offboardingPresence.task_writers.userIds.length} task
        writers · {offboardingPresence.qa_feedback.userIds.length} QA feedback. Task
        authors: → Writers. Person who filed the flag: → QA.
      </p>

      <FlagsTable
        flags={filteredFlags}
        status={status}
        offboardingPresence={offboardingPresence}
        importedByRoster={importedByRoster}
        personImportState={personImportState}
        onImportPerson={importPersonToOffboarding}
        emptyMessage={
          reasonFilter === "all"
            ? `No ${status} QA flags in the current snapshot.`
            : "No flags match this reason filter."
        }
      />
    </div>
  );
}

function PersonOffboardingImportActions(props: {
  person: SeniorReviewFlagPerson;
  offboardingPresence: SeniorReviewFlagsOffboardingPresence;
  importedByRoster: ImportedByRoster;
  personImportState: Record<string, PersonImportState>;
  onImportPerson: (
    person: SeniorReviewFlagPerson,
    roster: SeniorReviewFlagsOffboardingRoster,
    roleLabel: string,
  ) => void;
  roleLabel: string;
}) {
  const personKey = seniorReviewWriterStorageKey(props.person);
  if (!personKey) {
    return (
      <p className="mt-2 text-xs text-zinc-600">No Fleet id or email for import</p>
    );
  }

  const rosters: SeniorReviewFlagsOffboardingRoster[] = ["task_writers", "qa_feedback"];

  return (
    <div className="mt-2 space-y-2">
      {rosters.map((roster) => {
        const stateKey = `${roster}:${personKey}`;
        const state = props.personImportState[stateKey];
        const slice = props.offboardingPresence[roster];
        const onRoster = isPersonOnOffboardingRoster(
          props.person,
          slice,
          props.importedByRoster[roster],
        );
        const label = roster === "task_writers" ? "Writers" : "QA";
        const href = offboardingReviewActivePath(roster);

        if (
          onRoster ||
          state?.kind === "already_on_dashboard" ||
          state?.kind === "imported"
        ) {
          const tasksSummary =
            state?.kind === "imported" && roster === "task_writers"
              ? formatTasksFetchSummary(state.tasksFetch)
              : null;
          return (
            <div key={roster} className="space-y-0.5 text-xs">
              <span className="text-emerald-400/90">
                {state?.kind === "imported" ? `Added to ${label}` : `On ${label}`}
              </span>
              {tasksSummary ? (
                <p
                  className={
                    state?.kind === "imported" &&
                    state.tasksFetch &&
                    !state.tasksFetch.ok
                      ? "text-amber-300/80"
                      : "text-zinc-500"
                  }
                >
                  {tasksSummary}
                </p>
              ) : null}
              <Link href={href} className="block text-amber-200/80 hover:underline">
                Open {label} dashboard →
              </Link>
            </div>
          );
        }

        if (state?.kind === "loading") {
          return (
            <p key={roster} className="text-xs text-zinc-500">
              Adding to {label}
              {roster === "task_writers" ? " and fetching tasks" : ""}…
            </p>
          );
        }

        if (state?.kind === "not_in_users_json") {
          return (
            <p
              key={roster}
              className="text-xs text-amber-300/80"
              title="Not found in users.json or Fleet"
            >
              Not in users.json or Fleet ({label})
            </p>
          );
        }

        if (state?.kind === "error") {
          return (
            <div key={roster} className="space-y-0.5">
              <p className="text-xs text-red-300">{state.message}</p>
              <button
                type="button"
                onClick={() =>
                  props.onImportPerson(props.person, roster, props.roleLabel)
                }
                className="text-xs text-amber-200/80 hover:underline"
              >
                Retry → {label}
              </button>
            </div>
          );
        }

        return (
          <button
            key={roster}
            type="button"
            onClick={() =>
              props.onImportPerson(props.person, roster, props.roleLabel)
            }
            className="mr-1 rounded border border-zinc-700 px-2 py-1 text-xs text-zinc-300 hover:border-amber-700/70 hover:text-amber-100"
          >
            → {label}
          </button>
        );
      })}
    </div>
  );
}

function FlagsTable(props: {
  flags: SeniorReviewFlagRow[];
  status: SeniorReviewFlagStatus;
  offboardingPresence: SeniorReviewFlagsOffboardingPresence;
  importedByRoster: ImportedByRoster;
  personImportState: Record<string, PersonImportState>;
  onImportPerson: (
    person: SeniorReviewFlagPerson,
    roster: SeniorReviewFlagsOffboardingRoster,
    roleLabel: string,
  ) => void;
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
                  <PersonOffboardingImportActions
                    person={flag.task.creator}
                    offboardingPresence={props.offboardingPresence}
                    importedByRoster={props.importedByRoster}
                    personImportState={props.personImportState}
                    onImportPerson={props.onImportPerson}
                    roleLabel="flagged task author"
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
                  <PersonOffboardingImportActions
                    person={flag.flagger}
                    offboardingPresence={props.offboardingPresence}
                    importedByRoster={props.importedByRoster}
                    personImportState={props.personImportState}
                    onImportPerson={props.onImportPerson}
                    roleLabel="QA flagger"
                  />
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
