import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
import type { FleetRecentTaskTimelineEntry } from "@/lib/fleet-recent-task-timeline";
import {
  recentTaskFeedbackVerdictLabel,
  type RecentTaskFeedbackAnalysisResponse,
  type RecentTaskFeedbackVerdict,
} from "@/lib/offboarding-recent-tasks-feedback-analysis-types";

export type OffboardingRecentTasksPdfInput = {
  generatedAtIso: string;
  user: {
    userId: string;
    displayName: string;
    email: string | null;
  };
  tasks: FleetRecentTaskSummary[];
  feedbackAnalysis?: RecentTaskFeedbackAnalysisResponse | null;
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

function projectLabel(task: FleetRecentTaskSummary): string {
  const name = task.projectName?.trim() || null;
  const key = task.projectKey?.trim() || null;
  if (name && key && name.toLowerCase() !== key.toLowerCase()) {
    return `${name} (${key})`;
  }
  return name ?? key ?? "—";
}

function buildTimelineEntryHtml(entry: FleetRecentTaskTimelineEntry): string {
  if (entry.kind === "version") {
    return `<div class="timeline-entry version">
  <div class="timeline-label">Version ${escapeHtml(String(entry.versionNo ?? "?"))}${entry.envKey ? ` · ${escapeHtml(entry.envKey)}` : ""} · ${escapeHtml(formatDate(entry.createdAt))}</div>
  <pre class="prompt">${escapeHtml(entry.prompt?.trim() || "—")}</pre>
</div>`;
  }

  const outcome = entry.isPositive ? "Approved" : "Revision requested";
  const meta = [
    outcome,
    entry.rejectionReasonLabel,
    entry.promptQualityRating ? `Rating: ${entry.promptQualityRating}` : null,
    formatDate(entry.createdAt),
  ]
    .filter(Boolean)
    .join(" · ");

  return `<div class="timeline-entry feedback${entry.isPositive ? " positive" : ""}">
  <div class="timeline-label">QA feedback · ${escapeHtml(meta)}</div>
  <pre class="feedback-body">${escapeHtml(entry.feedbackContent?.trim() || "—")}</pre>
</div>`;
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

function buildFeedbackAnalysisHtml(
  analysis: RecentTaskFeedbackAnalysisResponse,
): string {
  const patternsHtml =
    analysis.analysis.patterns?.length ?
      `<div class="analysis-patterns">
  <h4>Patterns</h4>
  <ul>${analysis.analysis.patterns.map((pattern) => `<li>${escapeHtml(pattern)}</li>`).join("")}</ul>
</div>`
    : "";

  const tasksHtml = analysis.analysis.tasks
    .map((task) => {
      const itemsHtml = task.items
        .map(
          (item) =>
            `<li class="analysis-item ${verdictClass(item.verdict)}">
  <p class="analysis-item-head"><strong>Feedback #${escapeHtml(String(item.feedbackId))}</strong> · ${escapeHtml(recentTaskFeedbackVerdictLabel(item.verdict))}</p>
  <p class="analysis-item-body">${escapeHtml(item.rationale)}</p>
</li>`,
        )
        .join("");

      return `<article class="analysis-task">
  <p class="analysis-task-key">${escapeHtml(task.taskKey)}</p>
  <p class="analysis-task-summary">${escapeHtml(task.taskSummary)}</p>
  ${itemsHtml ? `<ul class="analysis-items">${itemsHtml}</ul>` : ""}
</article>`;
    })
    .join("\n");

  return `<section class="feedback-analysis">
  <h2>Feedback follow-through analysis</h2>
  <div class="analysis-summary">${escapeHtml(analysis.analysis.overallSummary)}</div>
  ${patternsHtml}
  <div class="analysis-tasks">${tasksHtml}</div>
</section>`;
}

function buildTaskHtml(task: FleetRecentTaskSummary, index: number): string {
  const timelineHtml =
    task.timeline.length > 0
      ? task.timeline.map(buildTimelineEntryHtml).join("\n")
      : "<p class=\"empty\">No version history found.</p>";

  return `<article class="task">
  <div class="task-head">
    <strong>${index + 1}. ${escapeHtml(task.key ?? task.id)}</strong>
  </div>
  <table class="meta-table">
    <tr><th>Project</th><td>${escapeHtml(projectLabel(task))}</td></tr>
    <tr><th>Environment</th><td>${escapeHtml(task.envKey ?? "—")}</td></tr>
    <tr><th>Lifecycle</th><td>${escapeHtml(task.taskLifecycleStatus ?? "—")}</td></tr>
    <tr><th>Created</th><td>${escapeHtml(formatDate(task.createdAt))}</td></tr>
    <tr><th>Versions</th><td>${task.versionCount} version${task.versionCount === 1 ? "" : "s"}, ${task.feedbackCount} feedback</td></tr>
  </table>
  <h3>Version history &amp; feedback</h3>
  <div class="timeline">${timelineHtml}</div>
</article>`;
}

export function buildOffboardingRecentTasksReportHtml(
  input: OffboardingRecentTasksPdfInput,
): string {
  const generatedText = formatDate(input.generatedAtIso);
  const userLine = [
    input.user.displayName,
    input.user.email,
    `user_id: ${input.user.userId}`,
  ]
    .filter(Boolean)
    .join(" · ");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Recent production tasks — ${escapeHtml(input.user.displayName)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { color: #18181b; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 10.5pt; line-height: 1.45; margin: 0; padding: 10mm 12mm; }
  h1 { font-size: 18pt; margin: 0 0 5pt; }
  h2 { border-bottom: 1px solid #e4e4e7; font-size: 12pt; margin: 16pt 0 8pt; padding-bottom: 4pt; }
  h3 { color: #52525b; font-size: 9pt; margin: 8pt 0 4pt; text-transform: uppercase; letter-spacing: 0.04em; }
  p { margin: 6pt 0; }
  .meta { color: #52525b; font-size: 9.5pt; margin-bottom: 14pt; }
  .task { border: 1px solid #e4e4e7; border-radius: 7px; margin: 0 0 14pt; padding: 10pt 12pt; page-break-inside: avoid; }
  .task-head { margin-bottom: 8pt; }
  .meta-table { border-collapse: collapse; font-size: 9.5pt; margin: 0 0 6pt; width: 100%; }
  .meta-table th { color: #71717a; font-weight: 600; padding: 3pt 8pt 3pt 0; text-align: left; vertical-align: top; width: 22%; }
  .meta-table td { padding: 3pt 0; vertical-align: top; }
  .timeline { display: flex; flex-direction: column; gap: 8pt; margin-top: 6pt; }
  .timeline-entry { border-radius: 5px; padding: 8pt; page-break-inside: avoid; }
  .timeline-entry.version { background: #f8fafc; border: 1px solid #e2e8f0; }
  .timeline-entry.feedback { background: #fffbeb; border: 1px solid #fde68a; }
  .timeline-entry.feedback.positive { background: #ecfdf5; border-color: #a7f3d0; }
  .timeline-label { color: #52525b; font-size: 8.5pt; font-weight: 600; margin-bottom: 4pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .prompt, .feedback-body { background: #fff; border: 1px solid #e4e4e7; border-radius: 4px; color: #27272a; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 8.5pt; line-height: 1.35; margin: 0; padding: 7pt; white-space: pre-wrap; word-break: break-word; }
  .empty { color: #71717a; font-size: 9pt; margin: 0; }
  .feedback-analysis { border: 1px solid #ddd6fe; border-radius: 7px; margin: 0 0 16pt; padding: 10pt 12pt; page-break-inside: avoid; }
  .analysis-summary { background: #faf5ff; border: 1px solid #e9d5ff; border-radius: 5px; font-size: 9.5pt; margin: 0 0 10pt; padding: 8pt; }
  .analysis-patterns { margin: 0 0 10pt; }
  .analysis-patterns h4, .analysis-tasks h4 { color: #52525b; font-size: 8.5pt; margin: 0 0 4pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .analysis-patterns ul { margin: 0; padding-left: 16pt; }
  .analysis-task { border-top: 1px solid #e4e4e7; margin-top: 8pt; padding-top: 8pt; }
  .analysis-task-key { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 9.5pt; font-weight: 600; margin: 0 0 4pt; }
  .analysis-task-summary { color: #52525b; font-size: 9pt; margin: 0 0 6pt; }
  .analysis-items { list-style: none; margin: 0; padding: 0; }
  .analysis-item { border-radius: 5px; margin: 0 0 6pt; padding: 7pt; page-break-inside: avoid; }
  .analysis-item-head { font-size: 8.5pt; font-weight: 600; margin: 0 0 4pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .analysis-item-body { font-size: 9pt; line-height: 1.4; margin: 0; }
  .verdict-addressed { background: #ecfdf5; border: 1px solid #a7f3d0; }
  .verdict-partial { background: #fffbeb; border: 1px solid #fde68a; }
  .verdict-ignored { background: #fff1f2; border: 1px solid #fecdd3; }
  .verdict-na { background: #f4f4f5; border: 1px solid #e4e4e7; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>Recent production tasks</h1>
  <p class="meta">${escapeHtml(userLine)}<br />Generated: ${escapeHtml(generatedText)}<br />Up to 10 most recent production tasks with full version history and QA feedback.</p>
  ${input.feedbackAnalysis ? buildFeedbackAnalysisHtml(input.feedbackAnalysis) : ""}
  <h2>Tasks</h2>
  ${
    input.tasks.length > 0
      ? input.tasks.map((task, i) => buildTaskHtml(task, i)).join("\n")
      : "<p>No production tasks to export.</p>"
  }
  <p class="hint">Use your browser&rsquo;s print dialog and choose <strong>Save as PDF</strong>.</p>
</body>
</html>`;
}

export function downloadOffboardingRecentTasksPdf(
  input: OffboardingRecentTasksPdfInput,
): void {
  const html = buildOffboardingRecentTasksReportHtml(input);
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
