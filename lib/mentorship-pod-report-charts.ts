import { buildLineChartSvg } from "@/lib/line-chart-svg";
import type {
  MentorshipPodReportSlackWeeklyPoint,
  MentorshipPodReportTrendSeries,
} from "@/lib/mentorship-pod-report-types";

export function buildPodVolumeTrendChartSvg(
  trends: MentorshipPodReportTrendSeries,
): string {
  if (trends.points.length === 0) {
    return `<p class="muted">No pod activity in the last ${trends.windowDays} days.</p>`;
  }

  return buildLineChartSvg({
    title: `Tasks & feedback · last ${trends.windowDays} days (UTC)`,
    xLabels: trends.points.map((p) => p.label),
    series: [
      {
        key: "tasks",
        label: "Tasks",
        color: "#d97706",
        fill: "#d97706",
        values: trends.points.map((p) => p.tasks),
      },
      {
        key: "feedback",
        label: "Feedback",
        color: "#0284c7",
        fill: "#0284c7",
        values: trends.points.map((p) => p.feedback),
      },
    ],
  });
}

export function buildSlackWeeklyMessagesBarChartSvg(
  weekly: MentorshipPodReportSlackWeeklyPoint[],
): string {
  if (weekly.length === 0) {
    return `<p class="muted">No Slack messages in the archive for this channel.</p>`;
  }

  const max = Math.max(1, ...weekly.map((w) => w.messageCount));
  const w = 640;
  const h = 180;
  const padL = 36;
  const padR = 24;
  const padT = 24;
  const padB = 32;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const barW = innerW / weekly.length - 4;
  const labelStep = Math.max(1, Math.ceil(weekly.length / 6));

  const bars = weekly
    .map((point, i) => {
      const barH = (point.messageCount / max) * innerH;
      const x = padL + i * (innerW / weekly.length) + 2;
      const y = padT + innerH - barH;
      const showLabel =
        i === 0 || i === weekly.length - 1 || i % labelStep === 0;
      let label = "";
      if (showLabel) {
        const anchor =
          i === 0 ? "start" : i === weekly.length - 1 ? "end" : "middle";
        const labelX =
          i === 0
            ? padL
            : i === weekly.length - 1
              ? padL + innerW
              : x + barW / 2;
        label = `<text x="${labelX}" y="${h - 6}" text-anchor="${anchor}" font-size="9" fill="#6b7280">${escapeSvgText(point.label)}</text>`;
      }
      return `<g>
        <rect x="${x}" y="${y}" width="${Math.max(2, barW)}" height="${barH}" rx="2" fill="#7c3aed" fill-opacity="0.85">
          <title>${escapeSvgText(`${point.label}: ${point.messageCount} message${point.messageCount === 1 ? "" : "s"}`)}</title>
        </rect>
        ${label}
      </g>`;
    })
    .join("");

  return `<figure class="bar-chart print-colors">
  <svg viewBox="0 0 ${w} ${h}" role="img" aria-hidden="true" class="print-colors">
    <text x="${padL}" y="14" font-size="11" fill="#374151" font-weight="600">Weekly Slack messages (human posts)</text>
    ${bars}
    <line x1="${padL}" y1="${padT + innerH}" x2="${padL + innerW}" y2="${padT + innerH}" stroke="#d1d5db" stroke-width="1" />
  </svg>
</figure>`;
}

function escapeSvgText(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildPodQaRejectionTrendChartSvg(
  trends: MentorshipPodReportTrendSeries,
): string {
  const hasClassified = trends.points.some(
    (p) => p.qaRejectionRatePercent != null,
  );
  if (!hasClassified) {
    return `<p class="muted">No classified QA outcomes in the last ${trends.windowDays} days.</p>`;
  }

  return buildLineChartSvg({
    title: `QA rejection rate · last ${trends.windowDays} days (UTC)`,
    xLabels: trends.points.map((p) => p.label),
    yMax: 100,
    yTickSuffix: "%",
    series: [
      {
        key: "qaRejection",
        label: "QA rejection",
        color: "#dc2626",
        fill: "#dc2626",
        values: trends.points.map((p) => p.qaRejectionRatePercent),
      },
    ],
  });
}
