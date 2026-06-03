import path from "node:path";
import { formatActiveMemberRosterDetail } from "@/lib/mentorship-slack-engagement-shared";
import type { PodSlackEngagementSnapshot } from "@/lib/mentorship-slack-engagement";

function formatArchiveDate(iso: string | null): string {
  if (!iso) return "unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function StatCard(props: {
  label: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-4">
      <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
        {props.label}
      </p>
      <p className="mt-2 font-[family-name:var(--font-mono)] text-2xl tabular-nums text-zinc-100">
        {props.value}
      </p>
      <p className="mt-2 text-xs leading-relaxed text-zinc-500">{props.detail}</p>
    </div>
  );
}

function WeeklyMessagesChart(props: {
  weekly: PodSlackEngagementSnapshot["weeklyMessages"];
}) {
  const { weekly } = props;
  if (weekly.length === 0) return null;

  const max = Math.max(1, ...weekly.map((w) => w.messageCount));
  const w = 640;
  const h = 160;
  const padL = 36;
  const padR = 8;
  const padT = 20;
  const padB = 28;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const barW = innerW / weekly.length - 4;

  return (
    <svg
      viewBox={`0 0 ${w} ${h}`}
      className="h-auto w-full max-h-[200px] text-zinc-600"
      role="img"
      aria-label="Weekly Slack messages in this pod channel"
    >
      <title>Weekly Slack messages</title>
      {weekly.map((point, i) => {
        const barH = (point.messageCount / max) * innerH;
        const x = padL + i * (innerW / weekly.length) + 2;
        const y = padT + innerH - barH;
        return (
          <g key={point.weekKey}>
            <rect
              x={x}
              y={y}
              width={Math.max(2, barW)}
              height={barH}
              rx={2}
              fill="rgb(167, 139, 250)"
              fillOpacity={0.85}
            >
              <title>{`${point.label}: ${point.messageCount} message${point.messageCount === 1 ? "" : "s"}`}</title>
            </rect>
            {(i === 0 ||
              i === weekly.length - 1 ||
              i % Math.ceil(weekly.length / 6) === 0) && (
              <text
                x={x + barW / 2}
                y={h - 8}
                textAnchor="middle"
                className="fill-zinc-500 text-[9px]"
              >
                {point.label}
              </text>
            )}
          </g>
        );
      })}
      <line
        x1={padL}
        y1={padT + innerH}
        x2={padL + innerW}
        y2={padT + innerH}
        stroke="currentColor"
        strokeOpacity={0.25}
      />
    </svg>
  );
}

function formatPercent(n: number | null): string {
  if (n == null) return "—";
  return `${n}%`;
}

export function MentorshipPodSlackEngagement(props: {
  snapshot: PodSlackEngagementSnapshot;
}) {
  const { snapshot } = props;

  if (snapshot.unavailableReason) {
    return (
      <section className="rounded-2xl border border-amber-900/50 bg-amber-950/20 p-4 sm:p-5">
        <h2 className="text-lg font-medium text-amber-100/90">Slack engagement</h2>
        <p className="mt-2 text-sm leading-relaxed text-amber-200/70">
          {snapshot.unavailableReason}
        </p>
        <p className="mt-3 text-xs text-amber-200/50">
          Refresh the archive with{" "}
          <code className="rounded bg-black/30 px-1 py-0.5 font-mono text-[11px]">
            npm run mentorship:slack-members -- --fetch
          </code>
        </p>
      </section>
    );
  }

  const active7 = snapshot.activeMembers.find((w) => w.windowDays === 7);
  const active30 = snapshot.activeMembers.find((w) => w.windowDays === 30);
  const reply7 = snapshot.mentorReply.find((w) => w.windowDays === 7);
  const reply30 = snapshot.mentorReply.find((w) => w.windowDays === 30);
  const archiveLabel = snapshot.sqlitePath
    ? path.basename(path.dirname(snapshot.sqlitePath))
    : null;

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/50 p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-medium text-zinc-100">Slack engagement</h2>
          <p className="mt-1 text-sm text-zinc-500">
            {snapshot.channelName ? `#${snapshot.channelName}` : "Pod channel"} · human
            messages from slackdump
            {archiveLabel ? ` (${archiveLabel})` : ""}
          </p>
          <p className="mt-1 text-xs text-zinc-600">
            Data through {formatArchiveDate(snapshot.latestHumanMessageAtIso)} · archive
            file {formatArchiveDate(snapshot.archiveUpdatedAtIso)}
          </p>
        </div>
        <p className="text-[11px] text-zinc-600">
          Sync with{" "}
          <code className="font-mono text-zinc-500">mentorship:slack-members --fetch</code>
        </p>
      </div>

      {snapshot.archiveLooksStale ? (
        <div
          className="mb-4 rounded-lg border border-amber-800/60 bg-amber-950/30 px-3 py-2.5 text-sm text-amber-100/90"
          role="status"
        >
          This archive looks out of date (no messages from the last couple of days). Metrics
          reflect archived history only, not live Slack. Run{" "}
          <code className="rounded bg-black/25 px-1 py-0.5 font-mono text-xs">
            npm run mentorship:slack-members -- --fetch
          </code>{" "}
          to refresh <code className="font-mono text-xs">mentorship/slackdump-archive</code>.
        </div>
      ) : null}

      <div className="mb-5 rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-3 sm:p-4">
        <h3 className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
          Weekly messages
        </h3>
        <div className="mt-3">
          <WeeklyMessagesChart weekly={snapshot.weeklyMessages} />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Active members · 7d"
          value={formatPercent(active7?.activePercent ?? null)}
          detail={
            active7 ? formatActiveMemberRosterDetail(active7) : "—"
          }
        />
        <StatCard
          label="Active members · 30d"
          value={formatPercent(active30?.activePercent ?? null)}
          detail={
            active30 ? formatActiveMemberRosterDetail(active30) : "—"
          }
        />
        <StatCard
          label="Mentor reply rate · 7d"
          value={formatPercent(reply7?.replyRatePercent ?? null)}
          detail={
            reply7
              ? `${reply7.mentorRepliedThreads} / ${reply7.menteeStartedThreads} mentee-started threads`
              : "No mentee-started threads"
          }
        />
        <StatCard
          label="Mentor reply rate · 30d"
          value={formatPercent(reply30?.replyRatePercent ?? null)}
          detail={
            reply30
              ? `${reply30.mentorRepliedThreads} / ${reply30.menteeStartedThreads} mentee-started threads`
              : "No mentee-started threads"
          }
        />
      </div>

      <p className="mt-4 text-xs leading-relaxed text-zinc-600">
        Active % uses pod members matched via CSV + Slack emails when possible; otherwise the
        full channel roster. Mentor reply rate counts multi-message threads started in the
        window by non-mentors, then checks for a later message from anyone counted as a mentor:
        Slack intro block, pod members with mentor role (matched via CSV), or extra ids in{" "}
        <code className="font-mono text-zinc-500">MENTORSHIP_EXTRA_MENTOR_SLACK_IDS</code>.
        Standalone posts with no replies are excluded.
      </p>
    </section>
  );
}
