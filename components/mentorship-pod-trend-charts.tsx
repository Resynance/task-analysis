import type { PodDailyTrendPoint, PodTrendSeries } from "@/lib/mentorship-pod-trends";

const W = 720;
const H = 220;
const PAD_L = 44;
const PAD_R = 12;
const PAD_T = 28;
const PAD_B = 36;

type ChartSeries = {
  key: string;
  label: string;
  color: string;
  fill: string;
  values: Array<number | null>;
};

function niceCeil(n: number): number {
  if (n <= 1) return 1;
  const exp = Math.floor(Math.log10(n));
  const f = n / 10 ** exp;
  let nf = 10;
  if (f <= 1) nf = 1;
  else if (f <= 2) nf = 2;
  else if (f <= 5) nf = 5;
  else nf = 10;
  return nf * 10 ** exp;
}

function pickYTicks(max: number): number[] {
  const step = max <= 5 ? 1 : Math.max(1, Math.round(max / 4));
  const ticks: number[] = [];
  for (let v = 0; v <= max; v += step) ticks.push(v);
  if (ticks.length === 0 || ticks[ticks.length - 1] !== max) ticks.push(max);
  return ticks;
}

function pickXLabelIndices(n: number): number[] {
  if (n <= 8) return [...Array(n).keys()];
  const out = new Set<number>();
  out.add(0);
  out.add(n - 1);
  const step = Math.ceil(n / 6);
  for (let i = 0; i < n; i += step) out.add(i);
  out.add(n - 1);
  return [...out].sort((a, b) => a - b);
}

function PodLineChart(props: {
  title: string;
  xLabels: string[];
  series: ChartSeries[];
  yMax?: number;
  ySuffix?: string;
}) {
  const { xLabels, series, title, yMax: yMaxProp, ySuffix = "" } = props;
  if (xLabels.length === 0) {
    return (
      <p className="py-8 text-center text-sm text-zinc-500">No data in range.</p>
    );
  }

  const innerW = W - PAD_L - PAD_R;
  const innerH = H - PAD_T - PAD_B;
  const n = xLabels.length;

  let maxY = 1;
  if (yMaxProp != null) {
    maxY = yMaxProp;
  } else {
    for (const s of series) {
      for (const v of s.values) {
        if (v != null) maxY = Math.max(maxY, v);
      }
    }
  }
  const maxTick = niceCeil(maxY);

  const xAt = (i: number) =>
    PAD_L + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const yAt = (v: number) => PAD_T + innerH - (v / maxTick) * innerH;

  const yTicks = pickYTicks(maxTick);
  const xLabelIndices = pickXLabelIndices(n);

  return (
    <div className="w-full">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full max-h-[280px] text-zinc-600"
        role="img"
        aria-label={title}
      >
        <title>{title}</title>
        <text
          x={PAD_L}
          y={14}
          className="fill-zinc-400 text-[11px] font-medium"
        >
          {title}
        </text>

        {yTicks.map((t) => {
          const y = yAt(t);
          return (
            <line
              key={t}
              x1={PAD_L}
              y1={y}
              x2={PAD_L + innerW}
              y2={y}
              stroke="currentColor"
              strokeOpacity={0.12}
              strokeWidth={1}
            />
          );
        })}

        {yTicks.map((t) => {
          const y = yAt(t);
          return (
            <text
              key={`yl-${t}`}
              x={PAD_L - 6}
              y={y + 4}
              textAnchor="end"
              className="fill-zinc-500 text-[10px]"
            >
              {t}
              {ySuffix}
            </text>
          );
        })}

        {series.map((s) => {
          const segments: Array<Array<{ x: number; y: number; i: number }>> = [];
          let current: Array<{ x: number; y: number; i: number }> = [];
          for (let i = 0; i < s.values.length; i += 1) {
            const v = s.values[i];
            if (v == null) {
              if (current.length > 0) segments.push(current);
              current = [];
              continue;
            }
            current.push({ x: xAt(i), y: yAt(v), i });
          }
          if (current.length > 0) segments.push(current);

          return (
            <g key={s.key}>
              {segments.map((seg, si) => {
                const floorY = PAD_T + innerH;
                const first = seg[0];
                const last = seg[seg.length - 1];
                const line = seg.map((p) => `L ${p.x},${p.y}`).join(" ");
                const area = `M ${first.x},${floorY} ${line} L ${last.x},${floorY} Z`;
                const points = seg.map((p) => `${p.x},${p.y}`).join(" ");
                return (
                  <g key={si}>
                    <path d={area} fill={s.fill} fillOpacity={0.12} stroke="none" />
                    <polyline
                      fill="none"
                      stroke={s.color}
                      strokeWidth={2}
                      strokeLinejoin="round"
                      strokeLinecap="round"
                      points={points}
                    />
                    {seg.map((p) => (
                      <circle
                        key={p.i}
                        cx={p.x}
                        cy={p.y}
                        r={3}
                        fill="#18181b"
                        stroke={s.color}
                        strokeWidth={1.5}
                      >
                        <title>{`${xLabels[p.i]}: ${s.values[p.i]}${ySuffix}`}</title>
                      </circle>
                    ))}
                  </g>
                );
              })}
            </g>
          );
        })}

        {xLabelIndices.map((i) => (
          <text
            key={xLabels[i]}
            x={xAt(i)}
            y={H - 10}
            textAnchor="middle"
            className="fill-zinc-500 text-[10px]"
          >
            {xLabels[i]}
          </text>
        ))}

        <line
          x1={PAD_L}
          y1={PAD_T + innerH}
          x2={PAD_L + innerW}
          y2={PAD_T + innerH}
          stroke="currentColor"
          strokeOpacity={0.2}
          strokeWidth={1}
        />
      </svg>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-5 text-xs text-zinc-500">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-2">
            <span
              className="h-2 w-6 rounded-sm"
              style={{ backgroundColor: s.color }}
              aria-hidden
            />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function MentorshipPodTrendCharts(props: { trends: PodTrendSeries }) {
  const { trends } = props;

  if (trends.points.length === 0) {
    return (
      <p className="rounded-xl border border-zinc-800/90 bg-zinc-950/40 px-4 py-6 text-center text-sm text-zinc-500">
        No pod activity in the last {trends.windowDays} days to chart.
      </p>
    );
  }

  const xLabels = trends.points.map((p) => p.label);
  const hasQa = trends.points.some((p) => p.qaRejectionRatePercent != null);

  const rangeStart = new Date(trends.sinceIso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const rangeEnd = new Date(trends.untilIso).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

  return (
    <section className="rounded-2xl border border-zinc-800/90 bg-zinc-950/50 p-4 sm:p-5">
      <div className="mb-4">
        <h2 className="text-lg font-medium text-zinc-100">Historical trends</h2>
        <p className="mt-1 text-sm text-zinc-500">
          Last {trends.windowDays} days (UTC) · {rangeStart} – {rangeEnd}
        </p>
        <p className="mt-2 text-xs leading-relaxed text-zinc-600">
          Daily pod totals by activity date. QA rejection is rejected ÷ (approved +
          rejected) among classified reviews the mentees created.
        </p>
      </div>

      <div className="mb-5 rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-3 sm:p-4">
        <PodLineChart
          title={`Tasks & feedback · last ${trends.windowDays} days`}
          xLabels={xLabels}
          series={[
            {
              key: "tasks",
              label: "Tasks",
              color: "rgb(251, 191, 36)",
              fill: "rgb(251, 191, 36)",
              values: trends.points.map((p: PodDailyTrendPoint) => p.tasks),
            },
            {
              key: "feedback",
              label: "Feedback",
              color: "rgb(56, 189, 248)",
              fill: "rgb(56, 189, 248)",
              values: trends.points.map((p) => p.feedback),
            },
          ]}
        />
      </div>

      <div className="rounded-xl border border-zinc-800/80 bg-zinc-950/40 p-3 sm:p-4">
        {hasQa ? (
          <PodLineChart
            title={`QA rejection rate · last ${trends.windowDays} days`}
            xLabels={xLabels}
            yMax={100}
            ySuffix="%"
            series={[
              {
                key: "qa",
                label: "QA rejection",
                color: "rgb(248, 113, 113)",
                fill: "rgb(248, 113, 113)",
                values: trends.points.map((p) => p.qaRejectionRatePercent),
              },
            ]}
          />
        ) : (
          <p className="py-8 text-center text-sm text-zinc-500">
            No classified QA outcomes in the last {trends.windowDays} days.
          </p>
        )}
      </div>
    </section>
  );
}
