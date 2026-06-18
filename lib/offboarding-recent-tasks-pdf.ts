import { fleetDashboardTaskLinkHtml } from "@/lib/fleet-expert-profile-url";
import type { FleetRecentTaskSummary } from "@/lib/fleet-user-recent-tasks";
import type { FleetRecentTaskTimelineEntry } from "@/lib/fleet-recent-task-timeline";
import { revisionWriterNotesFromVersion } from "@/lib/fleet-recent-task-timeline";
import {
  buildFeedbackFollowThroughAnalysisSectionHtml,
  OFFBOARDING_FEEDBACK_FOLLOW_THROUGH_ANALYSIS_STYLES,
} from "@/lib/offboarding-feedback-follow-through-pdf";
import type { RecentTaskFeedbackAnalysisResponse } from "@/lib/offboarding-recent-tasks-feedback-analysis-types";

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
    const writerNotes = revisionWriterNotesFromVersion(entry)?.trim();
    const writerNotesHtml = writerNotes
      ? `<div class="timeline-label writer-notes-label">Writer notes</div>
  <pre class="prompt writer-notes">${escapeHtml(writerNotes)}</pre>`
      : "";
    return `<div class="timeline-entry version">
  <div class="timeline-label">Version ${escapeHtml(String(entry.versionNo ?? "?"))}${entry.envKey ? ` · ${escapeHtml(entry.envKey)}` : ""} · ${escapeHtml(formatDate(entry.createdAt))}</div>
  <pre class="prompt">${escapeHtml(entry.prompt?.trim() || "—")}</pre>
  ${writerNotesHtml}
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

function buildTaskHtml(task: FleetRecentTaskSummary, index: number): string {
  const label = task.key ?? task.id;
  const taskTitle = fleetDashboardTaskLinkHtml(task.id, label, escapeHtml);
  const timelineHtml =
    task.timeline.length > 0
      ? task.timeline.map(buildTimelineEntryHtml).join("\n")
      : "<p class=\"empty\">No version history found.</p>";

  return `<article class="task">
  <div class="task-head">
    <strong>${index + 1}. ${taskTitle}</strong>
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
  a { color: #1d4ed8; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .timeline { display: flex; flex-direction: column; gap: 8pt; margin-top: 6pt; }
  .timeline-entry { border-radius: 5px; padding: 8pt; page-break-inside: avoid; }
  .timeline-entry.version { background: #f8fafc; border: 1px solid #e2e8f0; }
  .timeline-entry.feedback { background: #fffbeb; border: 1px solid #fde68a; }
  .timeline-entry.feedback.positive { background: #ecfdf5; border-color: #a7f3d0; }
  .timeline-label { color: #52525b; font-size: 8.5pt; font-weight: 600; margin-bottom: 4pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .prompt, .feedback-body { background: #fff; border: 1px solid #e4e4e7; border-radius: 4px; color: #27272a; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 8.5pt; line-height: 1.35; margin: 0; padding: 7pt; white-space: pre-wrap; word-break: break-word; }
  .writer-notes-label { margin-top: 6pt; }
  .writer-notes {
    background: #fafafa;
    border-color: #d4d4d8;
    margin-top: 0;
    max-width: 100%;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .timeline-entry { min-width: 0; max-width: 100%; }
  .empty { color: #71717a; font-size: 9pt; margin: 0; }
  ${OFFBOARDING_FEEDBACK_FOLLOW_THROUGH_ANALYSIS_STYLES}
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
  ${input.feedbackAnalysis ? buildFeedbackFollowThroughAnalysisSectionHtml(input.feedbackAnalysis) : ""}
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
