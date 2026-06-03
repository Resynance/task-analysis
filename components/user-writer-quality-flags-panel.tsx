import Link from "next/link";
import type { WriterQualityUserFlagsOnProfile } from "@/lib/writer-quality-analysis-user";

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export function UserWriterQualityFlagsPanel(props: {
  flags: WriterQualityUserFlagsOnProfile;
}) {
  const { flags } = props;

  return (
    <section className="rounded-2xl border border-rose-900/45 bg-rose-950/12 p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-rose-50/95">
            Writer quality alerts
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-rose-100/75">
            Flagged in{" "}
            <code className="text-rose-100/90">#{flags.channelName}</code> in the
            last {flags.windowDays} days (Repeat-QA Monitor). Same window as the{" "}
            <Link
              href="/special-projects/writer-quality-analysis"
              className="text-rose-200/95 underline-offset-2 hover:underline"
            >
              Writer Quality and Analysis
            </Link>{" "}
            project.
          </p>
          <p className="mt-2 text-xs text-rose-100/55">
            {formatWhen(flags.windowStartIso)} → {formatWhen(flags.windowEndIso)}
            {flags.archiveUpdatedAtIso
              ? ` · archive through ${formatWhen(flags.archiveUpdatedAtIso)}`
              : ""}
            {!flags.matchedInUsersJson ? " · Slack identity not in users.json" : ""}
          </p>
        </div>
        <div className="rounded-xl border border-rose-900/50 bg-zinc-950/50 px-4 py-3 text-center">
          <p className="text-[11px] uppercase tracking-wide text-rose-100/60">
            Alerts
          </p>
          <p className="mt-1 font-[family-name:var(--font-mono)] text-2xl font-semibold text-rose-50">
            {flags.flagCount}
          </p>
          {flags.latestFlagIso ? (
            <p className="mt-1 text-xs text-rose-100/55">
              Latest {formatWhen(flags.latestFlagIso)}
            </p>
          ) : null}
        </div>
      </div>

      {flags.flagEvents.length > 0 ? (
        <ul className="mt-5 flex flex-col gap-2">
          {flags.flagEvents.slice(0, 8).map((ev) => (
            <li
              key={ev.tsIso}
              className="rounded-lg border border-rose-900/35 bg-zinc-950/45 px-3 py-2 text-sm"
            >
              <span className="text-xs text-rose-100/50">
                {formatWhen(ev.tsIso)}
              </span>
              <p className="mt-1 text-rose-100/85">{ev.textExcerpt}</p>
            </li>
          ))}
        </ul>
      ) : null}
      {flags.flagEvents.length > 8 ? (
        <p className="mt-2 text-xs text-rose-100/50">
          + {flags.flagEvents.length - 8} more in project view
        </p>
      ) : null}
    </section>
  );
}
