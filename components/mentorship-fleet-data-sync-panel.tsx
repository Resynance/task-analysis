"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import {
  fleetDataSyncPhaseLabel,
  fleetDataSyncPhaseTone,
  runFleetDataSyncForMember,
  type FleetDataSyncProgress,
} from "@/lib/mentorship-fleet-data-sync-run";
import type { MentorshipFleetSyncTarget } from "@/lib/mentorship-pod-fleet-sync";

type Props = {
  targets: MentorshipFleetSyncTarget[];
  title?: string;
  subtitle?: string;
  buttonLabel?: string;
  runningLabel?: string;
  defaultOpen?: boolean;
  showPodNames?: boolean;
};

export function MentorshipFleetDataSyncPanel({
  targets,
  title = "Fleet data sync",
  subtitle = "Optional — pull tasks and QA feedback from Fleet for pod members",
  buttonLabel = "Sync tasks & feedback for all members",
  runningLabel = "Syncing members…",
  defaultOpen = false,
  showPodNames = false,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(defaultOpen);
  const [running, setRunning] = useState(false);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, FleetDataSyncProgress>>({});

  const syncableCount = useMemo(
    () => targets.filter((target) => target.fleetUserId).length,
    [targets],
  );
  const skippedCount = targets.length - syncableCount;
  const membershipCount = useMemo(
    () => targets.reduce((sum, target) => sum + Math.max(1, target.podNames.length), 0),
    [targets],
  );

  function setTargetProgress(syncKey: string, update: FleetDataSyncProgress): void {
    setProgress((prev) => ({ ...prev, [syncKey]: update }));
  }

  async function runSync(): Promise<void> {
    if (running || syncableCount === 0) return;

    setRunning(true);
    setGlobalError(null);
    setProgress(
      Object.fromEntries(
        targets.map((target) => [
          target.syncKey,
          {
            phase: target.fleetUserId ? ("pending" as const) : ("skipped" as const),
            message: target.fleetUserId ? null : "No matched Fleet user id",
          },
        ]),
      ),
    );

    try {
      for (const target of targets) {
        try {
          await runFleetDataSyncForMember(target, (update) =>
            setTargetProgress(target.syncKey, update),
          );
        } catch (error) {
          setTargetProgress(target.syncKey, {
            phase: "error",
            message:
              error instanceof Error ? error.message : "Sync failed for this member",
          });
        }
      }
      router.refresh();
    } catch (error) {
      setGlobalError(
        error instanceof Error ? error.message : "Fleet sync failed unexpectedly",
      );
    } finally {
      setRunning(false);
    }
  }

  if (targets.length === 0) return null;

  return (
    <section className="rounded-xl border border-zinc-800/80 bg-zinc-950/40">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition hover:bg-zinc-900/40"
        aria-expanded={open}
      >
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-base font-semibold text-zinc-100">
            {title}
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500">{subtitle}</p>
        </div>
        <span className="shrink-0 text-xs text-zinc-500" aria-hidden>
          {open ? "▴" : "▾"}
        </span>
      </button>

      {open ? (
        <div className="border-t border-zinc-800/80 px-4 py-4">
          <p className="max-w-3xl text-sm leading-relaxed text-zinc-500">
            Runs the same <span className="text-zinc-400">Get My Tasks</span> and{" "}
            <span className="text-zinc-400">Get My Feedback</span> flows used in offboarding
            review for each member with a matched Fleet user id. Missing QA feedback rows are
            ingested automatically. Requires a valid Fleet session cookie on the server (
            <code className="font-mono text-zinc-600">FLEET_SESSION_COOKIE</code>).
            {showPodNames && membershipCount > targets.length ? (
              <>
                {" "}
                Members in multiple pods are synced once (
                {membershipCount} memberships → {targets.length} people).
              </>
            ) : null}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={running || syncableCount === 0}
              onClick={() => void runSync()}
              className="inline-flex items-center rounded-lg border border-amber-700/50 bg-amber-950/30 px-3 py-2 text-xs font-medium text-amber-100 transition hover:border-amber-600/60 hover:bg-amber-950/50 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {running ? runningLabel : buttonLabel}
            </button>
            <p className="text-xs text-zinc-600">
              {syncableCount} of {targets.length} people matched to Fleet
              {skippedCount > 0 ? ` · ${skippedCount} skipped` : ""}
            </p>
          </div>

          {globalError ? (
            <p className="mt-3 text-sm text-rose-300/90" role="alert">
              {globalError}
            </p>
          ) : null}

          {Object.keys(progress).length > 0 ? (
            <ul className="mt-4 max-h-96 space-y-2 overflow-y-auto">
              {targets.map((target) => {
                const row = progress[target.syncKey];
                return (
                  <li
                    key={target.syncKey}
                    className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 rounded-lg border border-zinc-800/60 bg-zinc-900/30 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="font-medium text-zinc-200">{target.displayName}</span>
                      <span className="ml-2 text-zinc-600">{target.role.toLowerCase()}</span>
                      {showPodNames && target.podNames.length > 0 ? (
                        <p className="mt-0.5 text-[11px] text-zinc-600">
                          {target.podNames.join(", ")}
                        </p>
                      ) : null}
                    </div>
                    <div className="text-right">
                      <span className={fleetDataSyncPhaseTone(row?.phase ?? "pending")}>
                        {fleetDataSyncPhaseLabel(row?.phase ?? "pending")}
                      </span>
                      {row?.message ? (
                        <p className="mt-0.5 max-w-sm text-[11px] leading-snug text-zinc-500">
                          {row.message}
                        </p>
                      ) : null}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
