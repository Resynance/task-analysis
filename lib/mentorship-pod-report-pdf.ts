import {
  buildPodQaRejectionTrendChartSvg,
  buildPodVolumeTrendChartSvg,
  buildSlackWeeklyMessagesBarChartSvg,
} from "@/lib/mentorship-pod-report-charts";
import {
  formatMentorshipPodWindowRange,
  type MentorshipPodReportData,
  type MentorshipPodReportLifecycleCount,
  type MentorshipPodReportMember,
  type MentorshipPodReportMetrics,
  type MentorshipPodReportMenteeRow,
  type MentorshipPodReportRejectionReasonBreakdown,
  type MentorshipPodReportSlackEngagement,
  type MentorshipPodReportWindow,
} from "@/lib/mentorship-pod-report-types";
import {
  POD_MEMBER_JOIN_GROUPS,
  type PodMemberJoinBucket,
} from "@/lib/mentorship-pod-member-join-ui";
import { formatActiveMemberRosterDetail } from "@/lib/mentorship-slack-engagement-shared";
import { compareByLastName } from "@/lib/person-name-sort";

function lifecycleBadgeTone(key: string): string {
  if (key === "production") return "production";
  if (key === "staging") return "staging";
  if (key === "_unset") return "unset";
  return "other";
}

export type MentorshipPodReportPdfInput = {
  data: MentorshipPodReportData;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatSlackArchiveDate(iso: string | null): string {
  if (!iso) return "unknown";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

function formatSlackPercent(n: number | null): string {
  if (n == null) return "—";
  return `${n}%`;
}

function formatGeneratedAt(iso: string): string {
  const gen = new Date(iso);
  if (Number.isNaN(gen.getTime())) return escapeHtml(iso);
  return escapeHtml(
    gen.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
  );
}

function formatQaRejectionRate(
  rate: number | null,
  feedbackCount: number,
): string {
  if (feedbackCount === 0) return "—";
  if (rate == null) return "—";
  return `${rate}%`;
}

function lifecycleBadgesHtml(
  counts: MentorshipPodReportLifecycleCount[],
  options?: { compact?: boolean },
): string {
  if (counts.length === 0) {
    return options?.compact
      ? `<span class="muted">—</span>`
      : `<p class="muted lifecycle-empty">No tasks in this window.</p>`;
  }
  const wrapClass = options?.compact ? "lifecycle-badges lifecycle-badges-compact" : "lifecycle-badges";
  const badgeClass = options?.compact ? "lifecycle-badge lifecycle-badge-sm" : "lifecycle-badge";
  const items = counts
    .map((c) => {
      const tone = lifecycleBadgeTone(c.key);
      return `<span class="${badgeClass} lifecycle-${escapeHtml(tone)}"><span class="lifecycle-label">${escapeHtml(c.label)}</span><span class="lifecycle-count">${c.count.toLocaleString()}</span></span>`;
    })
    .join("");
  return `<div class="${wrapClass}">${items}</div>`;
}

function totalsSummaryHtml(totals: MentorshipPodReportMetrics["totals"]): string {
  return `
    <div class="totals-grid">
      <div class="totals-card">
        <h4>Tasks</h4>
        <p><strong>${totals.promptCount}</strong></p>
      </div>
      <div class="totals-card">
        <h4>Feedback</h4>
        <p><strong>${totals.feedbackCount}</strong></p>
      </div>
      <div class="totals-card">
        <h4>QA rejection</h4>
        <p><strong>${escapeHtml(formatQaRejectionRate(totals.qaRejectionRatePercent, totals.feedbackCount))}</strong></p>
        <p class="mix">Rejected ÷ classified reviews they created</p>
      </div>
    </div>
  `;
}

function menteeSortKey(m: { label: string; userKey: string }) {
  return {
    displayName: m.label,
    email: m.userKey.startsWith("email:")
      ? m.userKey.slice("email:".length)
      : m.label,
  };
}

function sortMenteeMetricRows(
  rows: MentorshipPodReportMenteeRow[],
): MentorshipPodReportMenteeRow[] {
  return [...rows].sort((a, b) =>
    compareByLastName(menteeSortKey(a), menteeSortKey(b)),
  );
}

function joinBucketForMentee(
  m: MentorshipPodReportMenteeRow,
  joinByUserKey: Map<string, PodMemberJoinBucket>,
): PodMemberJoinBucket {
  return joinByUserKey.get(m.userKey.toLowerCase()) ?? "unknown";
}

function formatJoinBadgeForPdf(member: MentorshipPodReportMember): string {
  if (member.daysSinceJoin != null) {
    const days = member.daysSinceJoin;
    const text =
      days === 0 ? "Joined today" : days === 1 ? "Joined 1d ago" : `Joined ${days}d ago`;
    return `<span class="join-badge">${escapeHtml(text)}</span>`;
  }
  if (member.dateJoinedLabel) {
    return `<span class="join-badge">${escapeHtml(`Joined ${member.dateJoinedLabel}`)}</span>`;
  }
  return "";
}

function menteeNameCellHtml(
  m: MentorshipPodReportMenteeRow,
  joinByUserKey: Map<string, PodMemberJoinBucket>,
  podMentees: MentorshipPodReportMember[],
): string {
  const podMember = podMentees.find(
    (p) => p.userKey.toLowerCase() === m.userKey.toLowerCase(),
  );
  const badge = podMember ? formatJoinBadgeForPdf(podMember) : "";
  const bucket = joinBucketForMentee(m, joinByUserKey);
  return `<td class="name join-cell-${bucket}"><strong>${escapeHtml(m.label)}</strong>${badge}<br /><span class="sub">${escapeHtml(m.userKey)}</span></td>`;
}

function menteeTaskRowsHtml(
  metrics: MentorshipPodReportMetrics,
  joinByUserKey: Map<string, PodMemberJoinBucket>,
  podMentees: MentorshipPodReportMember[],
): string {
  if (metrics.mentees.length === 0) {
    return `<p class="muted">No mentees in this pod.</p>`;
  }

  const byBucket = new Map<PodMemberJoinBucket, MentorshipPodReportMenteeRow[]>();
  for (const group of POD_MEMBER_JOIN_GROUPS) {
    byBucket.set(group.bucket, []);
  }
  for (const m of metrics.mentees) {
    const bucket = joinBucketForMentee(m, joinByUserKey);
    const list = byBucket.get(bucket) ?? [];
    list.push(m);
    byBucket.set(bucket, list);
  }

  const sections = POD_MEMBER_JOIN_GROUPS.map((group) => {
    const rows = sortMenteeMetricRows(byBucket.get(group.bucket) ?? []);
    if (rows.length === 0) return "";

    const body = rows
      .map((m) => {
        const bucket = joinBucketForMentee(m, joinByUserKey);
        return `<tr class="join-row join-row-${bucket}">
        ${menteeNameCellHtml(m, joinByUserKey, podMentees)}
        <td class="num">${m.promptCount}</td>
        <td class="lifecycle-cell">${lifecycleBadgesHtml(m.lifecycleCounts, { compact: true })}</td>
      </tr>`;
      })
      .join("");

    return `
      <div class="join-group join-group-${group.bucket}">
        <h4 class="join-group-title">${escapeHtml(group.title)} <span class="join-group-count">(${rows.length})</span></h4>
        <p class="join-group-desc">${escapeHtml(group.description)}</p>
        <table class="mentees mentees-tasks">
          <thead>
            <tr>
              <th>Mentee</th>
              <th>Tasks</th>
              <th>Lifecycle</th>
            </tr>
          </thead>
          <tbody>${body}</tbody>
        </table>
      </div>`;
  }).filter(Boolean);

  return sections.join("") || `<p class="muted">No mentees in this pod.</p>`;
}

function menteeFeedbackRowsHtml(metrics: MentorshipPodReportMetrics): string {
  const withReviews = metrics.mentees.filter((m) => m.feedbackCount > 0);
  if (withReviews.length === 0) {
    return `<p class="muted">No mentees with QA feedback they created in this window.</p>`;
  }

  const sorted = sortMenteeMetricRows(withReviews);
  const rows = sorted
    .map(
      (m) => `<tr>
        <td class="name"><strong>${escapeHtml(m.label)}</strong><br /><span class="sub">${escapeHtml(m.userKey)}</span></td>
        <td class="num">${m.feedbackCount}</td>
        <td class="num">${escapeHtml(formatQaRejectionRate(m.qaRejectionRatePercent, m.feedbackCount))}</td>
      </tr>`,
    )
    .join("");

  return `<table class="mentees mentees-feedback">
    <thead>
      <tr>
        <th>Mentee</th>
        <th>Feedback</th>
        <th>QA rejection</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function buildJoinBucketMap(
  mentees: MentorshipPodReportMember[],
): Map<string, PodMemberJoinBucket> {
  const map = new Map<string, PodMemberJoinBucket>();
  for (const m of mentees) {
    map.set(m.userKey.toLowerCase(), m.joinBucket ?? "unknown");
  }
  return map;
}

function rejectionReasonBreakdownTableHtml(
  breakdown: MentorshipPodReportRejectionReasonBreakdown,
): string {
  if (breakdown.rejectedFeedbackCount === 0) {
    return `<p class="muted">No rejected QA feedback created by mentees in this window.</p>`;
  }
  const meta =
    breakdown.withoutReasonCount > 0
      ? `<p class="rejection-meta">${breakdown.rejectedFeedbackCount} rejected feedback response(s) · ${breakdown.withoutReasonCount} without a recorded reason label</p>`
      : `<p class="rejection-meta">${breakdown.rejectedFeedbackCount} rejected feedback response(s)</p>`;
  const displayRows = breakdown.groupedReasons.length > 0 ? breakdown.groupedReasons : breakdown.reasons;
  const rows = displayRows
    .map(
      (r) =>
        `<tr><td>${escapeHtml(r.reason)}</td><td class="num">${r.count.toLocaleString()}</td></tr>`,
    )
    .join("");
  return `${meta}
    <table class="rejection-reasons">
      <thead><tr><th>Reason</th><th class="num">Count</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

function rejectionReasonsSectionHtml(data: MentorshipPodReportData): string {
  const { allTime, last7Days, last30Days } = data.rejectionReasons;
  const hasAny =
    allTime.rejectedFeedbackCount > 0 ||
    last7Days.rejectedFeedbackCount > 0 ||
    last30Days.rejectedFeedbackCount > 0;

  if (!hasAny) {
    return `
    <section class="rejection-reasons-section">
      <h2>QA feedback rejection reasons</h2>
      <p class="muted">No rejected QA feedback from mentees in the imported data.</p>
    </section>`;
  }

  const column = (title: string, breakdown: MentorshipPodReportRejectionReasonBreakdown) =>
    `<div class="rejection-reason-col">
      <h3 class="subsection">${escapeHtml(title)}</h3>
      ${rejectionReasonBreakdownTableHtml(breakdown)}
    </div>`;

  return `
    <section class="rejection-reasons-section">
      <h2>QA feedback rejection reasons</h2>
      <p class="rejection-note">Rejection reasons on QA feedback created by mentees as reviewers (not QA on their own tasks, task lifecycle, or discard). Multi-reason labels are split into individual reasons.</p>
      <div class="rejection-reasons-grid">
        ${column(allTime.windowLabel, allTime)}
        ${column(last7Days.windowLabel, last7Days)}
        ${column(last30Days.windowLabel, last30Days)}
      </div>
    </section>`;
}

function windowSectionHtml(
  window: MentorshipPodReportWindow,
  podMentees: MentorshipPodReportMember[],
): string {
  const range = formatMentorshipPodWindowRange(window);
  const joinByUserKey = buildJoinBucketMap(podMentees);
  return `
    <section class="window-section">
      <h2>${escapeHtml(window.label)} <span class="range">(${escapeHtml(range)})</span></h2>
      <h3 class="subsection">Pod totals</h3>
      ${totalsSummaryHtml(window.metrics.totals)}
      <h3 class="subsection">Task lifecycle</h3>
      ${lifecycleBadgesHtml(window.metrics.totals.lifecycleCounts)}
      <h3 class="subsection">Tasks by mentee (by join date)</h3>
      <p class="tasks-by-join-note">Grouped by Fleet join date. Task counts and lifecycle only.</p>
      ${menteeTaskRowsHtml(window.metrics, joinByUserKey, podMentees)}
      <h3 class="subsection">Feedback by mentee</h3>
      ${menteeFeedbackRowsHtml(window.metrics)}
    </section>`;
}

function trendsSectionHtml(data: MentorshipPodReportData): string {
  const range = formatWindowLabel(
    new Date(data.trends.sinceIso),
    new Date(data.trends.untilIso),
  );
  return `
    <section class="trends-section">
      <h2>Historical trends <span class="range">(${escapeHtml(range)})</span></h2>
      <p class="trends-note">Daily pod totals by activity date. QA rejection is among classified reviews mentees created.</p>
      <div class="chart-block">
        ${buildPodVolumeTrendChartSvg(data.trends)}
      </div>
      <div class="chart-block">
        ${buildPodQaRejectionTrendChartSvg(data.trends)}
      </div>
    </section>`;
}

function formatWindowLabel(since: Date, until: Date): string {
  const opts: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    year: "numeric",
  };
  return `${since.toLocaleDateString(undefined, opts)} – ${until.toLocaleDateString(undefined, opts)}`;
}

function slackStatCardHtml(
  label: string,
  value: string,
  detail: string,
): string {
  return `<div class="totals-card">
    <h4>${escapeHtml(label)}</h4>
    <p><strong>${escapeHtml(value)}</strong></p>
    <p class="mix">${escapeHtml(detail)}</p>
  </div>`;
}

function slackEngagementSectionHtml(
  slack: MentorshipPodReportSlackEngagement,
): string {
  if (slack.unavailableReason) {
    return `
    <section class="slack-section slack-unavailable">
      <h2>Slack engagement</h2>
      <p class="slack-unavailable-msg">${escapeHtml(slack.unavailableReason)}</p>
      <p class="muted">Refresh with <code>npm run mentorship:slack-members -- --fetch</code>.</p>
    </section>`;
  }

  const active7 = slack.activeMembers.find((w) => w.windowDays === 7);
  const active30 = slack.activeMembers.find((w) => w.windowDays === 30);
  const reply7 = slack.mentorReply.find((w) => w.windowDays === 7);
  const reply30 = slack.mentorReply.find((w) => w.windowDays === 30);
  const channelLabel = slack.channelName
    ? `#${slack.channelName}`
    : "Pod channel";

  const staleBanner = slack.archiveLooksStale
    ? `<p class="slack-stale">Archive looks out of date (no messages from the last couple of days). Metrics reflect archived history only. Run <code>npm run mentorship:slack-members -- --fetch</code> to refresh <code>mentorship/slackdump-archive</code>.</p>`
    : "";

  const active7Detail = active7 ? formatActiveMemberRosterDetail(active7) : "—";
  const active30Detail = active30
    ? formatActiveMemberRosterDetail(active30)
    : "—";
  const reply7Detail = reply7
    ? `${reply7.mentorRepliedThreads} / ${reply7.menteeStartedThreads} mentee-started threads`
    : "No mentee-started threads";
  const reply30Detail = reply30
    ? `${reply30.mentorRepliedThreads} / ${reply30.menteeStartedThreads} mentee-started threads`
    : "No mentee-started threads";

  return `
    <section class="slack-section">
      <h2>Slack engagement</h2>
      <p class="slack-meta">${escapeHtml(channelLabel)} · human messages from slackdump</p>
      <p class="slack-meta subtle">Data through ${escapeHtml(formatSlackArchiveDate(slack.latestHumanMessageAtIso))} · archive file ${escapeHtml(formatSlackArchiveDate(slack.archiveUpdatedAtIso))}</p>
      ${staleBanner}
      <div class="chart-block">
        ${buildSlackWeeklyMessagesBarChartSvg(slack.weeklyMessages)}
      </div>
      <div class="slack-stats-grid">
        ${slackStatCardHtml("Active members · 7d", formatSlackPercent(active7?.activePercent ?? null), active7Detail)}
        ${slackStatCardHtml("Active members · 30d", formatSlackPercent(active30?.activePercent ?? null), active30Detail)}
        ${slackStatCardHtml("Mentor reply rate · 7d", formatSlackPercent(reply7?.replyRatePercent ?? null), reply7Detail)}
        ${slackStatCardHtml("Mentor reply rate · 30d", formatSlackPercent(reply30?.replyRatePercent ?? null), reply30Detail)}
      </div>
      <p class="slack-footnote">Active % uses pod members matched via CSV + Slack emails when possible; otherwise the full channel roster. Mentor reply rate counts multi-message threads started in the window by non-mentors with a later reply from a mentor (Slack intro, pod mentor role, or MENTORSHIP_EXTRA_MENTOR_SLACK_IDS). Standalone posts with no replies are excluded.</p>
    </section>`;
}

function rosterHtml(data: MentorshipPodReportData): string {
  const mentorLine =
    data.pod.mentors.length > 0
      ? data.pod.mentors.map((m) => escapeHtml(m.label)).join(", ")
      : "—";
  const menteeCells =
    data.pod.mentees.length > 0
      ? data.pod.mentees
          .map((m) => `<span class="roster-name">${escapeHtml(m.label)}</span>`)
          .join("")
      : `<span class="roster-name muted">—</span>`;

  return `
    <section class="roster roster-compact">
      <h2>Pod roster</h2>
      <p class="roster-summary">${data.pod.mentors.length} mentor(s) · ${data.pod.mentees.length} mentee(s)</p>
      <p class="roster-mentors-line"><span class="roster-role">Mentors</span> ${mentorLine}</p>
      <p class="roster-mentees-heading"><span class="roster-role">Mentees</span></p>
      <div class="roster-mentees-grid">${menteeCells}</div>
    </section>`;
}

const PRINT_STYLES = `
  body {
    font-family: Arial, Helvetica, sans-serif;
    margin: 24px;
    color: #111827;
    line-height: 1.45;
    font-size: 10.5pt;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  h1 { margin: 0 0 6px; font-size: 20pt; }
  h2 {
    font-size: 14pt;
    margin: 28px 0 10px;
    padding-bottom: 4px;
    border-bottom: 1px solid #d1d5db;
    page-break-after: avoid;
  }
  h2 .range { font-size: 11pt; font-weight: normal; color: #6b7280; }
  h3.subsection {
    font-size: 10pt;
    margin: 16px 0 8px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #4b5563;
  }
  .meta { font-size: 9.5pt; color: #4b5563; margin-bottom: 20px; }
  .meta p { margin: 4px 0; }
  .desc { margin: 12px 0 0; color: #374151; }
  .totals-grid {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 12px;
    margin-bottom: 16px;
  }
  .totals-card {
    border: 1px solid #e5e7eb;
    border-radius: 6px;
    padding: 10px 12px;
    background: #f9fafb;
  }
  .totals-card h4 {
    margin: 0 0 6px;
    font-size: 9pt;
    text-transform: uppercase;
    color: #6b7280;
  }
  .totals-card p { margin: 4px 0; font-size: 10pt; }
  .mix { font-size: 8.5pt; color: #6b7280; }
  .lifecycle-badges {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 16px;
  }
  .lifecycle-badge {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 10px;
    border-radius: 999px;
    border: 1px solid #d1d5db;
    font-size: 9pt;
    background: #f3f4f6;
    color: #374151;
  }
  .lifecycle-count {
    font-variant-numeric: tabular-nums;
    font-weight: 600;
  }
  .lifecycle-production {
    border-color: #6ee7b7;
    background: #ecfdf5;
    color: #047857;
  }
  .lifecycle-staging {
    border-color: #fcd34d;
    background: #fffbeb;
    color: #b45309;
  }
  .lifecycle-unset {
    border-color: #d1d5db;
    background: #f9fafb;
    color: #6b7280;
  }
  .lifecycle-other {
    border-color: #7dd3fc;
    background: #f0f9ff;
    color: #0369a1;
  }
  .lifecycle-empty { margin-bottom: 16px; }
  .lifecycle-badges-compact {
    margin: 0;
    gap: 4px;
  }
  .lifecycle-badge-sm {
    padding: 2px 6px;
    font-size: 7.5pt;
    gap: 4px;
  }
  td.lifecycle-cell {
    min-width: 120px;
    vertical-align: top;
  }
  .roster-compact {
    page-break-inside: avoid;
    margin-bottom: 12px;
  }
  .roster-compact h2 { margin: 16px 0 6px; }
  .roster-summary {
    margin: 0 0 8px;
    font-size: 9pt;
    color: #6b7280;
  }
  .roster-mentors-line {
    margin: 0 0 6px;
    font-size: 8.5pt;
    line-height: 1.35;
  }
  .roster-mentees-heading {
    margin: 0 0 4px;
    font-size: 8.5pt;
    line-height: 1.2;
  }
  .roster-role {
    font-size: 8pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #6b7280;
    margin-right: 6px;
  }
  .roster-mentees-grid {
    display: grid;
    grid-template-columns: repeat(5, 1fr);
    gap: 1px 10px;
    font-size: 8pt;
    line-height: 1.25;
  }
  .roster-name {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  table.mentees {
    width: 100%;
    border-collapse: collapse;
    font-size: 9pt;
    margin-top: 8px;
  }
  table.mentees th,
  table.mentees td {
    border: 1px solid #e5e7eb;
    padding: 6px 8px;
    vertical-align: top;
  }
  table.mentees th {
    background: #f3f4f6;
    font-weight: 600;
    text-align: left;
  }
  td.name strong { font-size: 9.5pt; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .sub { font-size: 7.5pt; color: #9ca3af; font-family: ui-monospace, monospace; }
  .muted { color: #9ca3af; font-size: 9pt; }
  .window-section { page-break-inside: avoid; }
  .slack-section { margin-top: 8px; page-break-inside: avoid; }
  .slack-meta { font-size: 9.5pt; color: #4b5563; margin: 4px 0; }
  .slack-meta.subtle { font-size: 8.5pt; color: #6b7280; }
  .slack-stale {
    margin: 10px 0;
    padding: 8px 10px;
    font-size: 9pt;
    color: #92400e;
    background: #fffbeb;
    border: 1px solid #fcd34d;
    border-radius: 6px;
  }
  .slack-unavailable-msg { color: #92400e; font-size: 10pt; margin: 8px 0; }
  .slack-stats-grid {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 12px;
    margin: 12px 0 8px;
  }
  .slack-footnote {
    font-size: 8.5pt;
    color: #6b7280;
    margin: 0;
    line-height: 1.4;
  }
  .bar-chart { margin: 0; }
  .bar-chart svg { width: 100%; height: auto; display: block; }
  code {
    font-family: ui-monospace, monospace;
    font-size: 8.5pt;
    background: #f3f4f6;
    padding: 1px 4px;
    border-radius: 3px;
  }
  .trends-section { margin-top: 8px; page-break-inside: avoid; }
  .trends-note { font-size: 9pt; color: #6b7280; margin: 0 0 12px; }
  .chart-block {
    margin-bottom: 20px;
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    padding: 12px 10px 8px;
    background: #fafafa;
  }
  .line-chart,
  .bar-chart {
    margin: 0;
    overflow: visible;
  }
  .line-chart > svg,
  .bar-chart > svg {
    width: 100%;
    height: auto;
    display: block;
    overflow: visible;
  }
  .chart-legend {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    align-items: center;
    gap: 8px 20px;
    margin-top: 10px;
    font-size: 9pt;
    color: #4b5563;
  }
  .legend-item {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    white-space: nowrap;
  }
  .legend-swatch {
    display: inline-block;
    width: 20px;
    height: 8px;
    min-width: 20px;
    max-width: 20px;
    min-height: 8px;
    max-height: 8px;
    border-radius: 2px;
    flex-shrink: 0;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .legend-label {
    line-height: 1.2;
  }
  .print-colors,
  .print-colors > svg,
  .print-colors > svg * {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .rejection-reasons-section {
    margin-top: 28px;
    page-break-inside: avoid;
  }
  .rejection-note,
  .rejection-meta {
    font-size: 8.5pt;
    color: #6b7280;
    margin: 0 0 10px;
  }
  .rejection-reasons-grid {
    display: grid;
    grid-template-columns: 1fr 1fr 1fr;
    gap: 16px;
    align-items: start;
  }
  .rejection-reason-col {
    min-width: 0;
  }
  table.rejection-reasons {
    width: 100%;
    border-collapse: collapse;
    font-size: 8.5pt;
    margin-top: 4px;
  }
  table.rejection-reasons th,
  table.rejection-reasons td {
    border: 1px solid #e5e7eb;
    padding: 4px 8px;
    text-align: left;
    vertical-align: top;
  }
  table.rejection-reasons th {
    background: #f3f4f6;
    font-weight: 600;
    color: #374151;
  }
  table.rejection-reasons td.num,
  table.rejection-reasons th.num {
    text-align: right;
    white-space: nowrap;
    width: 3.5em;
  }
  .tasks-by-join-note {
    font-size: 8.5pt;
    color: #6b7280;
    margin: 0 0 10px;
  }
  .join-group {
    margin-bottom: 16px;
    page-break-inside: avoid;
  }
  .join-group-title {
    margin: 0 0 2px;
    font-size: 9.5pt;
    font-weight: 600;
    color: #374151;
  }
  .join-group-count {
    font-weight: normal;
    color: #6b7280;
  }
  .join-group-desc {
    margin: 0 0 6px;
    font-size: 8pt;
    color: #6b7280;
  }
  .join-group-last_7_days {
    border-left: 3px solid #10b981;
    padding-left: 10px;
  }
  .join-group-last_8_to_14_days {
    border-left: 3px solid #0ea5e9;
    padding-left: 10px;
  }
  .join-group-unknown {
    border-left: 3px dashed #d1d5db;
    padding-left: 10px;
  }
  tr.join-row-last_7_days td {
    background: #ecfdf5;
  }
  tr.join-row-last_8_to_14_days td {
    background: #eff6ff;
  }
  tr.join-row-unknown td {
    background: #f9fafb;
  }
  .join-badge {
    display: inline-block;
    margin-left: 6px;
    padding: 1px 6px;
    border-radius: 999px;
    font-size: 7.5pt;
    font-weight: 600;
    vertical-align: middle;
    border: 1px solid #d1d5db;
    background: #fff;
    color: #4b5563;
  }
  tr.join-row-last_7_days .join-badge {
    border-color: #6ee7b7;
    background: #d1fae5;
    color: #047857;
  }
  tr.join-row-last_8_to_14_days .join-badge {
    border-color: #7dd3fc;
    background: #e0f2fe;
    color: #0369a1;
  }
  .hint {
    margin-top: 24px;
    padding: 8px 10px;
    font-size: 8.5pt;
    color: #6b7280;
    border: 1px dashed #d1d5db;
    border-radius: 4px;
  }
  @page { size: A4; margin: 14mm; }
  @media print {
    body {
      margin: 0;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .hint { display: none; }
    .window-section { page-break-before: auto; }
    .line-chart > svg,
    .line-chart > svg *,
    .bar-chart > svg,
    .bar-chart > svg *,
    .legend-swatch,
    .lifecycle-badge,
    .totals-card {
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
  }
`;

export function buildMentorshipPodReportPdfHtml(
  input: MentorshipPodReportPdfInput,
): string {
  const { data } = input;
  const title = escapeHtml(data.pod.name);

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Mentorship pod report — ${title}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  <h1>${title}</h1>
  <div class="meta">
    <p>Generated: ${formatGeneratedAt(data.generatedAtIso)}</p>
    ${data.pod.description ? `<p class="desc">${escapeHtml(data.pod.description)}</p>` : ""}
    <p>${data.pod.mentors.length} mentor(s) · ${data.pod.mentees.length} mentee(s)</p>
  </div>

  ${rosterHtml(data)}

  ${slackEngagementSectionHtml(data.slackEngagement)}

  ${trendsSectionHtml(data)}

  ${rejectionReasonsSectionHtml(data)}

  ${windowSectionHtml(data.last7Days, data.pod.mentees)}

  ${windowSectionHtml(data.last30Days, data.pod.mentees)}

  <p class="hint">
    Activity windows use each row&apos;s <strong>source created</strong> date when present, otherwise import <strong>created at</strong>.
    Task tables group mentees by Fleet join date (${escapeHtml(data.joinDatesExportRelativePath)}).
    Feedback tables are alphabetical and not grouped by join date.
    Tasks match the task author on import metadata. Feedback counts are QA reviews mentees created (createdBy on import).
    QA rejection is <strong>rejected ÷ (approved + rejected)</strong> among those reviews (not task discard or unrelated metrics).
    The feedback table lists only mentees with at least one task review in the window.
    In the print dialog, enable <strong>Background graphics</strong> (chart colors), turn off <strong>Headers and footers</strong>, and choose <strong>Save as PDF</strong>.
  </p>
  <script>
    window.addEventListener("load", () => {
      window.focus();
      window.print();
    });
  </script>
</body>
</html>`;
}

export function openMentorshipPodReportPdf(
  input: MentorshipPodReportPdfInput,
): void {
  const html = buildMentorshipPodReportPdfHtml(input);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (!win) {
    URL.revokeObjectURL(url);
    throw new Error(
      "Pop-up blocked. Allow pop-ups for this site, then try Export PDF again.",
    );
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
