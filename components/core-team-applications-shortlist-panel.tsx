"use client";

import type { CoreTeamShortlistEntry } from "@/lib/core-team-applications-shortlist-types";
import {
  CORE_TEAM_SHORTLIST_DIMENSION_LABELS,
  CORE_TEAM_SHORTLIST_DIMENSION_ORDER,
} from "@/lib/core-team-applications-shortlist-types";

function formatScore(value: number | null): string {
  return value == null ? "—" : String(value);
}

export function CoreTeamApplicationsShortlistPanel({
  shortlist,
}: {
  shortlist: CoreTeamShortlistEntry;
}) {
  return (
    <section className="space-y-4">
      <div>
        <h3 className="mb-2 text-[10px] uppercase tracking-wide text-zinc-600">Shortlist</h3>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {shortlist.rank != null ? (
            <span className="rounded-full border border-violet-800/60 bg-violet-950/40 px-2 py-0.5 text-violet-200/90">
              Rank {shortlist.rank}
            </span>
          ) : null}
          {shortlist.tier ? (
            <span className="rounded-full border border-zinc-700 bg-zinc-900/60 px-2 py-0.5 text-zinc-300">
              Tier {shortlist.tier}
            </span>
          ) : null}
          {shortlist.total != null ? (
            <span className="text-zinc-500">Total {shortlist.total}</span>
          ) : null}
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-zinc-800/80 bg-zinc-950/40">
        <table className="min-w-full text-left text-xs text-zinc-300">
          <thead className="border-b border-zinc-800/80 text-[10px] uppercase tracking-wide text-zinc-600">
            <tr>
              <th className="px-3 py-2 font-medium">Dimension</th>
              <th className="px-3 py-2 font-medium">Score</th>
            </tr>
          </thead>
          <tbody>
            {CORE_TEAM_SHORTLIST_DIMENSION_ORDER.map((key) => (
              <tr key={key} className="border-b border-zinc-900/80 last:border-0">
                <td className="px-3 py-2 text-zinc-400">
                  {CORE_TEAM_SHORTLIST_DIMENSION_LABELS[key]}
                </td>
                <td className="px-3 py-2 font-[family-name:var(--font-mono)]">
                  {formatScore(shortlist.dimensions[key])}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {shortlist.notes ? (
        <article className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-3">
          <h4 className="text-[10px] uppercase tracking-wide text-zinc-600">Notes</h4>
          <p className="mt-2 whitespace-pre-wrap text-sm text-zinc-300">{shortlist.notes}</p>
        </article>
      ) : null}
    </section>
  );
}
