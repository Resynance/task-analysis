import type { FleetRecentTaskTimelineEntry } from "@/lib/fleet-recent-task-timeline";
import {
  qaFeedbackConflictIssueLabel,
  QA_FEEDBACK_CONFLICTS_LIMIT,
  type QaFeedbackConflictCase,
  type QaFeedbackConflictIssueKind,
  type QaFeedbackConflictsAnalysisResponse,
} from "@/lib/offboarding-qa-feedback-conflicts-types";

export type OffboardingQaFeedbackConflictsPdfInput = {
  generatedAtIso: string;
  fetchedAtIso: string;
  user: {
    userId: string;
    displayName: string;
    email: string | null;
  };
  cases: QaFeedbackConflictCase[];
  analysis: QaFeedbackConflictsAnalysisResponse;
};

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

function issueClass(kind: QaFeedbackConflictIssueKind): string {
  switch (kind) {
    case "no_issue":
      return "issue-none";
    case "possible_gap":
      return "issue-gap";
    case "likely_conflict":
      return "issue-conflict";
    case "unclear":
      return "issue-unclear";
    case "not_applicable":
      return "issue-na";
  }
}

function buildTimelineEntryHtml(entry: FleetRecentTaskTimelineEntry): string {
  if (entry.kind === "version") {
    return `<div class="timeline-entry version">
  <div class="timeline-label">Version ${escapeHtml(String(entry.versionNo ?? "?"))}${entry.envKey ? ` · ${escapeHtml(entry.envKey)}` : ""} · ${escapeHtml(formatDate(entry.createdAt))}</div>
  <pre class="prompt">${escapeHtml(entry.prompt?.trim() || "—")}</pre>
</div>`;
  }

  const who = entry.createdBy ? ` · ${escapeHtml(entry.createdBy)}` : "";
  const outcome = entry.isPositive ? "Approved" : "Revision requested";
  const meta = [outcome, formatDate(entry.createdAt)]
    .filter(Boolean)
    .join(" · ");

  return `<div class="timeline-entry feedback${entry.isPositive ? " positive" : ""}">
  <div class="timeline-label">QA #${entry.id}${who} · ${escapeHtml(meta)}</div>
  <pre class="feedback-body">${escapeHtml(entry.feedbackContent?.trim() || "—")}</pre>
</div>`;
}

function buildAnalysisHtml(analysis: QaFeedbackConflictsAnalysisResponse): string {
  const patternsHtml =
    analysis.analysis.patterns?.length ?
      `<div class="analysis-patterns">
  <h4>Patterns</h4>
  <ul>${analysis.analysis.patterns.map((pattern) => `<li>${escapeHtml(pattern)}</li>`).join("")}</ul>
</div>`
    : "";

  const itemsHtml = analysis.analysis.items
    .map(
      (item) =>
        `<li class="analysis-item ${issueClass(item.issueKind)}">
  <p class="analysis-item-head"><strong>${escapeHtml(item.taskKey)}</strong> · Feedback #${escapeHtml(String(item.subjectFeedbackId))} · ${escapeHtml(qaFeedbackConflictIssueLabel(item.issueKind))}</p>
  <p class="analysis-item-body">${escapeHtml(item.rationale)}</p>
</li>`,
    )
    .join("");

  return `<section class="conflict-analysis">
  <h2>Conflict analysis</h2>
  <p class="analysis-meta">Model ${escapeHtml(analysis.model)} · ${analysis.caseCount} case${analysis.caseCount === 1 ? "" : "s"} · analyzed ${escapeHtml(formatDate(analysis.generatedAtIso))}</p>
  <div class="analysis-summary">${escapeHtml(analysis.analysis.overallSummary)}</div>
  ${patternsHtml}
  ${itemsHtml ? `<ul class="analysis-items">${itemsHtml}</ul>` : ""}
</section>`;
}

function buildLaterFeedbackHtml(qaCase: QaFeedbackConflictCase): string {
  if (qaCase.laterFeedback.length === 0) {
    return "<p class=\"empty\">No later feedback.</p>";
  }

  return qaCase.laterFeedback
    .map((later) => {
      const who = later.reviewerDisplayName ?? later.createdBy ?? "Unknown reviewer";
      const tone = later.isPositive ? "Approved" : "Revision requested";
      return `<div class="later-feedback">
  <p class="later-head"><strong>#${later.feedbackId}</strong> · ${escapeHtml(who)} · ${escapeHtml(tone)} · ${escapeHtml(formatDate(later.createdAt))}</p>
  <pre class="feedback-body">${escapeHtml(later.feedbackContent?.trim() || "—")}</pre>
</div>`;
    })
    .join("\n");
}

function buildCaseHtml(
  qaCase: QaFeedbackConflictCase,
  index: number,
  itemAnalysis?: QaFeedbackConflictsAnalysisResponse["analysis"]["items"][number],
): string {
  const subjectTone = qaCase.subjectIsPositive ? "Approved" : "Revision requested";
  const timelineHtml =
    qaCase.timeline.length > 0
      ? qaCase.timeline.map(buildTimelineEntryHtml).join("\n")
      : "<p class=\"empty\">No timeline entries.</p>";

  const findingHtml = itemAnalysis
    ? `<div class="case-finding ${issueClass(itemAnalysis.issueKind)}">
  <p class="finding-head">${escapeHtml(qaFeedbackConflictIssueLabel(itemAnalysis.issueKind))}</p>
  <p class="finding-body">${escapeHtml(itemAnalysis.rationale)}</p>
</div>`
    : "";

  return `<article class="case">
  <div class="case-head">
    <strong>${index + 1}. ${escapeHtml(qaCase.taskKey)}</strong>
  </div>
  <table class="meta-table">
    <tr><th>Project</th><td>${escapeHtml(qaCase.projectName ?? "—")}</td></tr>
    <tr><th>Lifecycle</th><td>${escapeHtml(qaCase.taskLifecycleStatus ?? "—")}</td></tr>
    <tr><th>Your review</th><td>#${qaCase.subjectFeedbackId} · ${escapeHtml(subjectTone)} · ${escapeHtml(formatDate(qaCase.subjectCreatedAt))}</td></tr>
    <tr><th>Later reviews</th><td>${qaCase.laterFeedback.length} from other reviewer${qaCase.laterFeedback.length === 1 ? "" : "s"}</td></tr>
  </table>
  ${findingHtml}
  <h3>Your feedback</h3>
  <pre class="feedback-body subject">${escapeHtml(qaCase.subjectFeedbackContent?.trim() || "—")}</pre>
  <h3>Later feedback from others</h3>
  ${buildLaterFeedbackHtml(qaCase)}
  <h3>Full timeline</h3>
  <div class="timeline">${timelineHtml}</div>
</article>`;
}

export function buildOffboardingQaFeedbackConflictsReportHtml(
  input: OffboardingQaFeedbackConflictsPdfInput,
): string {
  const userLine = [
    input.user.displayName,
    input.user.email,
    `user_id: ${input.user.userId}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const analysisByFeedbackId = new Map(
    input.analysis.analysis.items.map((item) => [item.subjectFeedbackId, item]),
  );

  const casesHtml = input.cases
    .map((qaCase, index) =>
      buildCaseHtml(qaCase, index, analysisByFeedbackId.get(qaCase.subjectFeedbackId)),
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>QA feedback conflicts — ${escapeHtml(input.user.displayName)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { color: #18181b; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 10.5pt; line-height: 1.45; margin: 0; padding: 10mm 12mm; }
  h1 { font-size: 18pt; margin: 0 0 5pt; }
  h2 { border-bottom: 1px solid #e4e4e7; font-size: 12pt; margin: 16pt 0 8pt; padding-bottom: 4pt; }
  h3 { color: #52525b; font-size: 9pt; margin: 10pt 0 4pt; text-transform: uppercase; letter-spacing: 0.04em; }
  p { margin: 6pt 0; }
  .meta { color: #52525b; font-size: 9.5pt; margin-bottom: 14pt; }
  .conflict-analysis { border: 1px solid #ddd6fe; border-radius: 7px; margin: 0 0 16pt; padding: 10pt 12pt; page-break-inside: avoid; }
  .analysis-meta { color: #71717a; font-size: 8.5pt; margin: 0 0 8pt; }
  .analysis-summary { background: #faf5ff; border: 1px solid #e9d5ff; border-radius: 5px; font-size: 9.5pt; margin: 0 0 10pt; padding: 8pt; }
  .analysis-patterns { margin: 0 0 10pt; }
  .analysis-patterns h4 { color: #52525b; font-size: 8.5pt; margin: 0 0 4pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .analysis-patterns ul { margin: 0; padding-left: 16pt; }
  .analysis-items { list-style: none; margin: 0; padding: 0; }
  .analysis-item { border-radius: 5px; margin: 0 0 6pt; padding: 7pt; page-break-inside: avoid; }
  .analysis-item-head { font-size: 8.5pt; font-weight: 600; margin: 0 0 4pt; }
  .analysis-item-body { font-size: 9pt; line-height: 1.4; margin: 0; }
  .issue-none { background: #ecfdf5; border: 1px solid #a7f3d0; }
  .issue-gap { background: #fffbeb; border: 1px solid #fde68a; }
  .issue-conflict { background: #fff1f2; border: 1px solid #fecdd3; }
  .issue-unclear { background: #f4f4f5; border: 1px solid #e4e4e7; }
  .issue-na { background: #f4f4f5; border: 1px solid #e4e4e7; }
  .case { border: 1px solid #e4e4e7; border-radius: 7px; margin: 0 0 14pt; padding: 10pt 12pt; page-break-inside: avoid; }
  .case-head { margin-bottom: 8pt; }
  .meta-table { border-collapse: collapse; font-size: 9.5pt; margin: 0 0 6pt; width: 100%; }
  .meta-table th { color: #71717a; font-weight: 600; padding: 3pt 8pt 3pt 0; text-align: left; vertical-align: top; width: 24%; }
  .meta-table td { padding: 3pt 0; vertical-align: top; }
  .case-finding { border-radius: 5px; margin: 0 0 8pt; padding: 7pt; }
  .finding-head { font-size: 8.5pt; font-weight: 700; margin: 0 0 4pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .finding-body { font-size: 9pt; line-height: 1.4; margin: 0; }
  .later-feedback { background: #fffbeb; border: 1px solid #fde68a; border-radius: 5px; margin: 0 0 6pt; padding: 7pt; page-break-inside: avoid; }
  .later-head { font-size: 8.5pt; font-weight: 600; margin: 0 0 4pt; }
  .timeline { display: flex; flex-direction: column; gap: 8pt; margin-top: 6pt; }
  .timeline-entry { border-radius: 5px; padding: 8pt; page-break-inside: avoid; }
  .timeline-entry.version { background: #f8fafc; border: 1px solid #e2e8f0; }
  .timeline-entry.feedback { background: #fffbeb; border: 1px solid #fde68a; }
  .timeline-entry.feedback.positive { background: #ecfdf5; border-color: #a7f3d0; }
  .timeline-label { color: #52525b; font-size: 8.5pt; font-weight: 600; margin-bottom: 4pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .prompt, .feedback-body { background: #fff; border: 1px solid #e4e4e7; border-radius: 4px; color: #27272a; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 8.5pt; line-height: 1.35; margin: 0 0 6pt; padding: 7pt; white-space: pre-wrap; word-break: break-word; }
  .feedback-body.subject { background: #faf5ff; border-color: #e9d5ff; }
  .empty { color: #71717a; font-size: 9pt; margin: 0; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>QA feedback potential conflicts</h1>
  <p class="meta">${escapeHtml(userLine)}<br />Fleet data fetched: ${escapeHtml(formatDate(input.fetchedAtIso))}<br />Report generated: ${escapeHtml(formatDate(input.generatedAtIso))}<br />Up to ${QA_FEEDBACK_CONFLICTS_LIMIT} most recent tasks where another QA left feedback after this reviewer.</p>
  ${buildAnalysisHtml(input.analysis)}
  <h2>Cases</h2>
  ${casesHtml || "<p>No cases to export.</p>"}
  <p class="hint">Use your browser&rsquo;s print dialog and choose <strong>Save as PDF</strong>.</p>
</body>
</html>`;
}

export function downloadOffboardingQaFeedbackConflictsPdf(
  input: OffboardingQaFeedbackConflictsPdfInput,
): void {
  const html = buildOffboardingQaFeedbackConflictsReportHtml(input);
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
