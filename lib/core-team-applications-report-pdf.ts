import type {
  CoreTeamApplicantReportPdfInput,
  CoreTeamApplicantReportPdfSlackChannel,
} from "@/lib/core-team-applications-report-pdf-data";
import {
  slackEngagementGradeLabel,
  type CoreTeamApplicantSlackEngagementAnalysis,
} from "@/lib/core-team-applications-shared";
import type { CoreTeamInterestSurveyResponse } from "@/lib/core-team-applications-interest-survey-types";
import type { CoreTeamShortlistEntry } from "@/lib/core-team-applications-shortlist-types";
import {
  CORE_TEAM_SHORTLIST_DIMENSION_LABELS,
  CORE_TEAM_SHORTLIST_DIMENSION_ORDER,
} from "@/lib/core-team-applications-shortlist-types";

export type { CoreTeamApplicantReportPdfInput } from "@/lib/core-team-applications-report-pdf-data";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

function formatCount(value: number | null): string {
  return value == null ? "—" : String(value);
}

function formatPercent(value: number | null): string {
  return value == null ? "—" : `${value}%`;
}

function shortSlackChannelLabel(channelName: string): string {
  return channelName.replace(/^ext-fleet-/i, "");
}

function buildSlackChannelsHtml(
  title: string,
  channels: CoreTeamApplicantReportPdfSlackChannel[],
): string {
  if (channels.length === 0) {
    return `<p class="empty">No matched ${escapeHtml(title.toLowerCase())}.</p>`;
  }
  const rows = channels
    .map(
      (channel) =>
        `<tr><td>#${escapeHtml(shortSlackChannelLabel(channel.channelName))}</td><td>${channel.messageCount}</td><td>${channel.responseCount}</td></tr>`,
    )
    .join("\n");
  return `<h3>${escapeHtml(title)}</h3>
<table class="stats-table">
  <thead><tr><th>Channel</th><th>Messages</th><th>Responses</th></tr></thead>
  <tbody>${rows}</tbody>
</table>`;
}

function buildEngagementHtml(
  engagement: CoreTeamApplicantSlackEngagementAnalysis,
): string {
  const strengths =
    engagement.strengths.length > 0
      ? `<ul>${engagement.strengths.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
      : "<p class=\"empty\">None noted.</p>";
  const concerns =
    engagement.concerns.length > 0
      ? `<ul>${engagement.concerns.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
      : "<p class=\"empty\">None noted.</p>";
  const examples =
    engagement.notableExamples.length > 0
      ? `<ul>${engagement.notableExamples.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
      : "";

  return `<section class="section">
  <h2>Slack engagement review (LLM)</h2>
  <p class="meta-line">Analyzed ${escapeHtml(formatDate(engagement.analyzedAtIso))} · ${engagement.messageStats.transcriptMessageCount} messages across ${engagement.messageStats.channelCount} channels</p>
  <table class="stats-table grade-table">
    <tbody>
      <tr><th>Helpfulness</th><td>${escapeHtml(slackEngagementGradeLabel(engagement.helpfulnessGrade))}</td></tr>
      <tr><th>Engagement</th><td>${escapeHtml(slackEngagementGradeLabel(engagement.engagementGrade))}</td></tr>
    </tbody>
  </table>
  <h3>Helpfulness summary</h3>
  <p>${escapeHtml(engagement.helpfulnessSummary)}</p>
  <h3>Engagement summary</h3>
  <p>${escapeHtml(engagement.engagementSummary)}</p>
  <h3>Strengths</h3>
  ${strengths}
  <h3>Concerns</h3>
  ${concerns}
  ${examples ? `<h3>Notable examples</h3>${examples}` : ""}
  <p class="note">${escapeHtml(engagement.dataNote)}</p>
</section>`;
}

function buildInterestSurveyHtml(
  survey: CoreTeamInterestSurveyResponse,
): string {
  const answerBlocks = survey.answers
    .map((answer) => {
      const scoreLine = answer.score
        ? `<p class="meta-line">Score: ${escapeHtml(answer.score)}</p>`
        : "";
      const feedbackLine = answer.feedback
        ? `<p class="note">Feedback: ${escapeHtml(answer.feedback)}</p>`
        : "";
      return `<div class="survey-answer">
  <h3>${escapeHtml(answer.question)}</h3>
  <p>${escapeHtml(answer.answer).replace(/\n/g, "<br />")}</p>
  ${scoreLine}
  ${feedbackLine}
</div>`;
    })
    .join("\n");

  return `<section class="section">
  <h2>Interest application survey</h2>
  <p class="meta-line">Submitted: ${escapeHtml(formatDate(survey.submittedAtIso))}${
    survey.totalScore ? ` · Total score: ${escapeHtml(survey.totalScore)}` : ""
  }</p>
  ${answerBlocks || `<p class="empty">No written responses recorded.</p>`}
</section>`;
}

function buildShortlistHtml(shortlist: CoreTeamShortlistEntry): string {
  const dimensionRows = CORE_TEAM_SHORTLIST_DIMENSION_ORDER.map((key) => {
    const score = shortlist.dimensions[key];
    return `<tr><th>${escapeHtml(CORE_TEAM_SHORTLIST_DIMENSION_LABELS[key])}</th><td>${
      score == null ? "—" : escapeHtml(String(score))
    }</td></tr>`;
  }).join("\n");

  return `<section class="section">
  <h2>Shortlist</h2>
  <table class="stats-table">
    <tbody>
      <tr><th>Rank</th><td>${shortlist.rank ?? "—"}</td></tr>
      <tr><th>Tier</th><td>${shortlist.tier ? escapeHtml(shortlist.tier) : "—"}</td></tr>
      <tr><th>Total score</th><td>${shortlist.total ?? "—"}</td></tr>
      ${dimensionRows}
    </tbody>
  </table>
  ${
    shortlist.notes
      ? `<h3>Notes</h3><p>${escapeHtml(shortlist.notes).replace(/\n/g, "<br />")}</p>`
      : ""
  }
</section>`;
}

export function buildCoreTeamApplicantReportHtml(
  input: CoreTeamApplicantReportPdfInput,
): string {
  const userLine = [
    input.user.displayName,
    input.user.email,
    `user_id: ${input.user.userId}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const manualIds =
    input.slack.manualSlackUserIds.length > 0
      ? `<p class="meta-line">Manual Slack IDs: ${escapeHtml(input.slack.manualSlackUserIds.join(", "))}</p>`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Core team application — ${escapeHtml(input.user.displayName)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { color: #18181b; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 10.5pt; line-height: 1.45; margin: 0; padding: 10mm 12mm; }
  h1 { font-size: 18pt; margin: 0 0 5pt; }
  h2 { border-bottom: 1px solid #e4e4e7; font-size: 12pt; margin: 16pt 0 8pt; padding-bottom: 4pt; }
  h3 { color: #52525b; font-size: 9pt; margin: 10pt 0 4pt; text-transform: uppercase; letter-spacing: 0.04em; }
  p { margin: 6pt 0; }
  .meta { color: #52525b; font-size: 9.5pt; margin-bottom: 14pt; }
  .meta-line { color: #71717a; font-size: 9pt; }
  .section { margin-bottom: 12pt; }
  .stats-table { border-collapse: collapse; font-size: 9.5pt; margin: 6pt 0 10pt; width: 100%; }
  .stats-table th, .stats-table td { border-bottom: 1px solid #e4e4e7; padding: 5pt 8pt 5pt 0; text-align: left; vertical-align: top; }
  .stats-table th { color: #71717a; font-weight: 600; width: 34%; }
  .grade-table th { width: 28%; }
  ul { margin: 4pt 0 8pt; padding-left: 18pt; }
  li { margin: 2pt 0; }
  .empty { color: #71717a; font-size: 9.5pt; }
  .note { color: #71717a; font-size: 9pt; font-style: italic; }
  .survey-answer { margin-bottom: 10pt; page-break-inside: avoid; }
  .survey-answer p { white-space: pre-wrap; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>Core team application report</h1>
  <p class="meta">${escapeHtml(userLine)}<br />Generated: ${escapeHtml(formatDate(input.generatedAtIso))}${
    input.user.fleetExpertUrl
      ? `<br />Fleet: <a href="${escapeHtml(input.user.fleetExpertUrl)}">${escapeHtml(input.user.fleetExpertUrl)}</a>`
      : ""
  }</p>

  <section class="section">
    <h2>Tasks</h2>
    <p class="meta-line">Fleet data fetched: ${escapeHtml(formatDate(input.tasks.fetchedAtIso))}</p>
    <table class="stats-table">
      <tbody>
        <tr><th>Total tasks</th><td>${formatCount(input.tasks.total)}</td></tr>
        <tr><th>In production</th><td>${formatCount(input.tasks.inProduction)}</td></tr>
        <tr><th>Average revision count</th><td>${input.tasks.averageRevisionCount == null ? "—" : escapeHtml(String(input.tasks.averageRevisionCount))}</td></tr>
      </tbody>
    </table>
    ${input.tasks.revisionStatsNote ? `<p class="note">${escapeHtml(input.tasks.revisionStatsNote)}</p>` : ""}
  </section>

  <section class="section">
    <h2>Feedback provided</h2>
    <p class="meta-line">Fleet data fetched: ${escapeHtml(formatDate(input.feedback.fetchedAtIso))}</p>
    <table class="stats-table">
      <tbody>
        <tr><th>Total feedback</th><td>${formatCount(input.feedback.total)}</td></tr>
        <tr><th>Accepted</th><td>${formatCount(input.feedback.accepted)}</td></tr>
        <tr><th>Rejected</th><td>${formatCount(input.feedback.rejected)}</td></tr>
        <tr><th>Rejection rate</th><td>${formatPercent(input.feedback.rejectionPercent)}</td></tr>
      </tbody>
    </table>
  </section>

  ${input.interestSurvey ? buildInterestSurveyHtml(input.interestSurvey) : `<section class="section"><h2>Interest application survey</h2><p class="empty">No survey response matched this applicant.</p></section>`}

  ${input.shortlist ? buildShortlistHtml(input.shortlist) : `<section class="section"><h2>Shortlist</h2><p class="empty">No shortlist entry matched this applicant.</p></section>`}

  <section class="section">
    <h2>Slack activity</h2>
    <p class="meta-line">Computed: ${escapeHtml(formatDate(input.slack.computedAtIso))}</p>
    ${manualIds}
    ${buildSlackChannelsHtml("Designer channels", input.slack.designerChannels)}
    ${buildSlackChannelsHtml("Mentorship pods", input.slack.mentorshipChannels)}
  </section>

  ${input.slackEngagement ? buildEngagementHtml(input.slackEngagement) : `<section class="section"><h2>Slack engagement review (LLM)</h2><p class="empty">Not generated for this applicant.</p></section>`}

  <p class="hint">Use your browser&rsquo;s print dialog and choose <strong>Save as PDF</strong>.</p>
</body>
</html>`;
}

export function downloadCoreTeamApplicantReportPdf(
  input: CoreTeamApplicantReportPdfInput,
): void {
  const html = buildCoreTeamApplicantReportHtml(input);
  const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
  const printWindow = window.open(url, "_blank");
  if (!printWindow) {
    URL.revokeObjectURL(url);
    throw new Error(
      "Could not open print window. Allow pop-ups for this site and try again.",
    );
  }

  const cleanup = () => URL.revokeObjectURL(url);
  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    printWindow.focus();
    printWindow.print();
    setTimeout(cleanup, 60_000);
  };

  printWindow.addEventListener("load", () => setTimeout(triggerPrint, 200), {
    once: true,
  });
  setTimeout(triggerPrint, 1200);
}
