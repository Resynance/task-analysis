import type { PodLifecycleCount } from "@/lib/mentorship-pod-lifecycle";
import { lifecycleBadgeTone } from "@/lib/mentorship-pod-lifecycle";

const TONE_CLASS: Record<string, string> = {
  production:
    "border-emerald-800/70 bg-emerald-950/50 text-emerald-200",
  staging: "border-amber-800/70 bg-amber-950/50 text-amber-200",
  unset: "border-zinc-600 bg-zinc-900/80 text-zinc-400",
  other: "border-sky-800/70 bg-sky-950/40 text-sky-200",
};

export function MentorshipPodLifecycleBadges(props: {
  counts: PodLifecycleCount[];
  emptyLabel?: string;
}) {
  const { counts, emptyLabel = "No tasks in this window." } = props;

  if (counts.length === 0) {
    return <p className="text-sm text-zinc-500">{emptyLabel}</p>;
  }

  return (
    <ul className="flex flex-wrap gap-2">
      {counts.map((c) => {
        const tone = lifecycleBadgeTone(c.key);
        const cls = TONE_CLASS[tone] ?? TONE_CLASS.other;
        return (
          <li
            key={c.key}
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${cls}`}
          >
            <span>{c.label}</span>
            <span className="font-[family-name:var(--font-mono)] tabular-nums text-[11px] opacity-90">
              {c.count.toLocaleString()}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
