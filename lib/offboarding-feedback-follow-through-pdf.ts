import {
  recentTaskFeedbackVerdictLabel,
  type RecentTaskFeedbackAnalysisResponse,
  type RecentTaskFeedbackVerdict,
} from "@/lib/offboarding-recent-tasks-feedback-analysis-types";
import {
  feedbackFollowThroughSourceItemsById,
  feedbackFollowThroughTasksByKey,
  type FeedbackFollowThroughTaskContext,
  type OffboardingFeedbackFollowThroughReportContext,
} from "@/lib/offboarding-feedback-follow-through-report-context";
import { fleetDashboardTaskLinkHtml } from "@/lib/fleet-expert-profile-url";

export type OffboardingFeedbackFollowThroughPdfInput = {
  generatedAtIso: string;
  user: {
    userId: string;
    displayName: string;
    email: string | null;
  };
  analysis: RecentTaskFeedbackAnalysisResponse;
  sourceContext?: OffboardingFeedbackFollowThroughReportContext | null;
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

function verdictClass(verdict: RecentTaskFeedbackVerdict): string {
  switch (verdict) {
    case "addressed":
      return "verdict-addressed";
    case "partially_addressed":
      return "verdict-partial";
    case "ignored_or_missed":
      return "verdict-ignored";
    case "not_applicable":
      return "verdict-na";
  }
}

function projectLabel(task: FeedbackFollowThroughTaskContext): string {
  const name = task.projectName?.trim() || null;
  const key = task.projectKey?.trim() || null;
  if (name && key && name.toLowerCase() !== key.toLowerCase()) {
    return `${name} (${key})`;
  }
  return name ?? key ?? "—";
}

function formatLifecycleStatus(status: string | null | undefined): string {
  const value = status?.trim();
  if (!value) return "—";
  return value.replace(/_/g, " ");
}

export const OFFBOARDING_FEEDBACK_FOLLOW_THROUGH_ANALYSIS_STYLES = `
  .feedback-analysis { border: 1px solid #ddd6fe; border-radius: 7px; margin: 0 0 16pt; padding: 10pt 12pt; }
  .feedback-analysis > h2 { margin-top: 0; page-break-after: avoid; break-after: avoid-page; }
  .analysis-summary { background: #faf5ff; border: 1px solid #e9d5ff; border-radius: 5px; font-size: 9.5pt; margin: 0 0 10pt; padding: 8pt; page-break-inside: avoid; break-inside: avoid-page; }
  .analysis-patterns { margin: 0 0 10pt; }
  .analysis-patterns h4, .analysis-tasks h4 { color: #52525b; font-size: 8.5pt; margin: 0 0 4pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .analysis-patterns ul { margin: 0; padding-left: 16pt; }
  .analysis-tasks { display: block; }
  .analysis-task {
    background: #fafafa;
    border: 1px solid #d4d4d8;
    border-radius: 8px;
    box-shadow: 0 1px 2px rgba(24, 24, 27, 0.05);
    margin: 0 0 16pt;
    padding: 12pt 14pt;
    page-break-inside: avoid;
  }
  .analysis-task-header {
    border-bottom: 1px solid #e4e4e7;
    margin: 0 0 10pt;
    padding-bottom: 8pt;
  }
  .analysis-task-title {
    align-items: baseline;
    display: flex;
    flex-wrap: wrap;
    gap: 6pt;
    margin: 0 0 6pt;
  }
  .analysis-task-index {
    background: #4f46e5;
    border-radius: 4px;
    color: #fff;
    display: inline-block;
    font-size: 8pt;
    font-weight: 700;
    letter-spacing: 0.04em;
    line-height: 1;
    padding: 3pt 6pt;
    text-transform: uppercase;
  }
  .analysis-task-key {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 9.5pt;
    font-weight: 600;
    margin: 0;
    word-break: break-all;
  }
  .analysis-task-meta {
    border-collapse: collapse;
    font-size: 9pt;
    margin: 0;
    width: 100%;
  }
  .analysis-task-meta th {
    color: #71717a;
    font-weight: 600;
    padding: 2pt 10pt 2pt 0;
    text-align: left;
    vertical-align: top;
    white-space: nowrap;
    width: 18%;
  }
  .analysis-task-meta td {
    color: #27272a;
    padding: 2pt 0;
    vertical-align: top;
  }
  .analysis-task-summary {
    background: #f4f4f5;
    border-left: 3px solid #a1a1aa;
    border-radius: 0 4px 4px 0;
    color: #3f3f46;
    font-size: 9pt;
    line-height: 1.4;
    margin: 0 0 10pt;
    padding: 7pt 8pt;
  }
  .analysis-task-prompt-label {
    color: #52525b;
    font-size: 8.5pt;
    font-weight: 600;
    letter-spacing: 0.03em;
    margin: 0 0 4pt;
    text-transform: uppercase;
  }
  .analysis-task-prompt {
    background: #fff;
    border: 1px solid #e4e4e7;
    border-radius: 4px;
    color: #27272a;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 8.5pt;
    line-height: 1.35;
    margin: 0 0 10pt;
    padding: 7pt;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .analysis-feedback-heading {
    border-top: 1px dashed #d4d4d8;
    color: #52525b;
    font-size: 8.5pt;
    font-weight: 600;
    letter-spacing: 0.03em;
    margin: 0 0 8pt;
    padding-top: 10pt;
    text-transform: uppercase;
  }
  .analysis-items { list-style: none; margin: 0; padding: 0; }
  .analysis-item { border-radius: 5px; margin: 0 0 8pt; padding: 8pt; page-break-inside: avoid; }
  .analysis-item:last-child { margin-bottom: 0; }
  .analysis-item-head { font-size: 8.5pt; font-weight: 600; margin: 0 0 4pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .analysis-item-body { font-size: 9pt; line-height: 1.4; margin: 0; }
  .source-block { margin: 0 0 8pt; }
  .source-label {
    color: #52525b;
    font-size: 8.5pt;
    font-weight: 600;
    letter-spacing: 0.03em;
    margin: 8pt 0 3pt;
    text-transform: uppercase;
  }
  .source-meta { color: #71717a; font-size: 8.5pt; margin: 0 0 4pt; }
  .source-quote, .source-note {
    background: #fff;
    border: 1px solid #e4e4e7;
    border-radius: 4px;
    color: #27272a;
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: 8.5pt;
    line-height: 1.35;
    margin: 0 0 6pt;
    padding: 7pt;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .source-writer-notes {
    background: #fff7ed;
    border-color: #fdba74;
  }
  .source-missing { color: #71717a; font-size: 8.5pt; font-style: italic; margin: 0 0 6pt; }
  .verdict-addressed { background: #ecfdf5; border: 1px solid #a7f3d0; }
  .verdict-partial { background: #fffbeb; border: 1px solid #fde68a; }
  .verdict-ignored { background: #fff1f2; border: 1px solid #fecdd3; }
  .verdict-na { background: #f4f4f5; border: 1px solid #e4e4e7; }
`;

export function buildFeedbackFollowThroughAnalysisSectionHtml(
  analysis: RecentTaskFeedbackAnalysisResponse,
  options?: {
    heading?: string;
    includeHeading?: boolean;
    sourceContext?: OffboardingFeedbackFollowThroughReportContext | null;
  },
): string {
  const heading = options?.heading ?? "Feedback follow-through analysis";
  const includeHeading = options?.includeHeading ?? true;
  const sourceByFeedbackId = feedbackFollowThroughSourceItemsById(
    options?.sourceContext,
  );
  const tasksByKey = feedbackFollowThroughTasksByKey(options?.sourceContext);

  function buildTaskMetaHtml(
    taskContext: FeedbackFollowThroughTaskContext | undefined,
  ): string {
    if (!taskContext) {
      return `<table class="analysis-task-meta">
  <tr><th>Project</th><td>—</td></tr>
  <tr><th>Environment</th><td>—</td></tr>
  <tr><th>Lifecycle</th><td>—</td></tr>
</table>`;
    }

    return `<table class="analysis-task-meta">
  <tr><th>Project</th><td>${escapeHtml(projectLabel(taskContext))}</td></tr>
  <tr><th>Environment</th><td>${escapeHtml(taskContext.envKey ?? "—")}</td></tr>
  <tr><th>Lifecycle</th><td>${escapeHtml(formatLifecycleStatus(taskContext.taskLifecycleStatus))}</td></tr>
</table>`;
  }

  function buildTaskPromptHtml(
    taskContext: FeedbackFollowThroughTaskContext | undefined,
  ): string {
    const prompt = taskContext?.prompt?.trim();
    if (!prompt) return "";

    return `<p class="analysis-task-prompt-label">Prompt</p>
<pre class="analysis-task-prompt">${escapeHtml(prompt)}</pre>`;
  }

  const patternsHtml =
    analysis.analysis.patterns?.length ?
      `<div class="analysis-patterns">
  <h4>Patterns</h4>
  <ul>${analysis.analysis.patterns.map((pattern) => `<li>${escapeHtml(pattern)}</li>`).join("")}</ul>
</div>`
    : "";

  function buildSourceHtml(feedbackId: number | string): string {
    const source = sourceByFeedbackId.get(String(feedbackId));
    if (!source) return "";

    const metaParts = [
      source.rejectionReasonLabel ? `Reason: ${source.rejectionReasonLabel}` : null,
      source.promptQualityRating ? `Rating: ${source.promptQualityRating}` : null,
      source.feedbackCreatedAtIso ? `Provided ${formatDate(source.feedbackCreatedAtIso)}` : null,
    ].filter(Boolean);

    const feedbackBody =
      source.feedbackContent?.trim() ||
      source.generalFeedback?.trim() ||
      null;

    const attemptedHtml = source.attemptedActions
      ? `<p class="source-label">Attempted actions</p>
  <pre class="source-note">${escapeHtml(source.attemptedActions)}</pre>`
      : "";

    const taskFeedbackHtml = source.taskFeedbackDetail
      ? `<p class="source-label">Task issues called out</p>
  <pre class="source-note">${escapeHtml(source.taskFeedbackDetail)}</pre>`
      : "";

    let writerNotesHtml = "";
    const revisionWriterNotes =
      source.revisionWriterNotes?.trim() ||
      source.writerCommentForNextQa?.trim() ||
      null;
    const revisionWriterNotesVersionNo =
      source.revisionWriterNotesVersionNo ?? source.writerCommentVersionNo ?? null;

    if (revisionWriterNotes) {
      writerNotesHtml = `<p class="source-label">Writer's notes${
        revisionWriterNotesVersionNo != null
          ? ` (version ${revisionWriterNotesVersionNo})`
          : ""
      }</p>
  <pre class="source-note source-writer-notes">${escapeHtml(revisionWriterNotes)}</pre>`;
    } else if (revisionWriterNotesVersionNo != null) {
      writerNotesHtml = `<p class="source-missing">No writer's notes were recorded on version ${revisionWriterNotesVersionNo}.</p>`;
    } else {
      writerNotesHtml =
        '<p class="source-missing">No resubmitted revision followed this feedback.</p>';
    }

    return `<div class="source-block">
  <p class="source-label">QA feedback provided</p>
  ${metaParts.length > 0 ? `<p class="source-meta">${escapeHtml(metaParts.join(" · "))}</p>` : ""}
  ${
    feedbackBody
      ? `<pre class="source-quote">${escapeHtml(feedbackBody)}</pre>`
      : '<p class="source-missing">No feedback text was stored for this item.</p>'
  }
  ${attemptedHtml}
  ${taskFeedbackHtml}
  ${writerNotesHtml}
  <p class="source-label">Follow-through assessment</p>
</div>`;
  }

  const tasksHtml = analysis.analysis.tasks
    .map((task, taskIndex) => {
      const taskContext = tasksByKey.get(task.taskKey);
      const itemsHtml = task.items
        .map(
          (item) =>
            `<li class="analysis-item ${verdictClass(item.verdict)}">
  <p class="analysis-item-head"><strong>Feedback #${escapeHtml(String(item.feedbackId))}</strong> · ${escapeHtml(recentTaskFeedbackVerdictLabel(item.verdict))}</p>
  ${buildSourceHtml(item.feedbackId)}
  <p class="analysis-item-body">${escapeHtml(item.rationale)}</p>
</li>`,
        )
        .join("");

      return `<article class="analysis-task">
  <div class="analysis-task-header">
    <div class="analysis-task-title">
      <span class="analysis-task-index">Task ${taskIndex + 1}</span>
      <p class="analysis-task-key">${fleetDashboardTaskLinkHtml(task.taskKey, task.taskKey, escapeHtml)}</p>
    </div>
    ${buildTaskMetaHtml(taskContext)}
  </div>
  <p class="analysis-task-summary">${escapeHtml(task.taskSummary)}</p>
  ${buildTaskPromptHtml(taskContext)}
  ${itemsHtml ? `<p class="analysis-feedback-heading">Feedback follow-through</p><ul class="analysis-items">${itemsHtml}</ul>` : ""}
</article>`;
    })
    .join("\n");

  const headingHtml =
    includeHeading ? `<h2>${escapeHtml(heading)}</h2>` : "";

  return `<section class="feedback-analysis">
  ${headingHtml}
  <div class="analysis-summary">${escapeHtml(analysis.analysis.overallSummary)}</div>
  ${patternsHtml}
  <div class="analysis-tasks">${tasksHtml}</div>
</section>`;
}

export function buildOffboardingFeedbackFollowThroughReportHtml(
  input: OffboardingFeedbackFollowThroughPdfInput,
): string {
  const userLine = [
    input.user.displayName,
    input.user.email,
    `user_id: ${input.user.userId}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const generatedText = formatDate(input.generatedAtIso);
  const analyzedText = formatDate(input.analysis.generatedAtIso);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Revision feedback follow-through — ${escapeHtml(input.user.displayName)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { color: #18181b; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 10.5pt; line-height: 1.45; margin: 0; padding: 10mm 12mm; }
  h1 { font-size: 18pt; margin: 0 0 5pt; page-break-after: avoid; break-after: avoid-page; }
  h2 { border-bottom: 1px solid #e4e4e7; font-size: 12pt; margin: 12pt 0 8pt; padding-bottom: 4pt; }
  p { margin: 6pt 0; }
  .meta { color: #52525b; font-size: 9.5pt; margin-bottom: 8pt; }
  .scope { color: #3f3f46; font-size: 9.5pt; margin: 0 0 8pt; }
  ${OFFBOARDING_FEEDBACK_FOLLOW_THROUGH_ANALYSIS_STYLES}
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>Revision feedback follow-through</h1>
  <p class="meta">${escapeHtml(userLine)}<br />Generated: ${escapeHtml(generatedText)}</p>
  <p class="scope">${input.analysis.taskCount} task${input.analysis.taskCount === 1 ? "" : "s"} reviewed · ${input.analysis.revisionFeedbackCount} revision-requested feedback item${input.analysis.revisionFeedbackCount === 1 ? "" : "s"} · analyzed ${escapeHtml(analyzedText)}</p>
  ${buildFeedbackFollowThroughAnalysisSectionHtml(input.analysis, {
    sourceContext: input.sourceContext,
  })}
  <p class="hint">Use your browser&rsquo;s print dialog and choose <strong>Save as PDF</strong>.</p>
</body>
</html>`;
}

export function downloadOffboardingFeedbackFollowThroughPdf(
  input: OffboardingFeedbackFollowThroughPdfInput,
): void {
  const html = buildOffboardingFeedbackFollowThroughReportHtml(input);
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
