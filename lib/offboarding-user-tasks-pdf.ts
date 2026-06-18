import { fleetDashboardTaskLinkHtml } from "@/lib/fleet-expert-profile-url";

export type OffboardingUserTasksPdfRow = {
  taskId: string | null;
  taskKey: string | null;
  project: string | null;
  prompt: string;
  environment: string | null;
  lifecycleStage: string | null;
  createdAtIso: string | null;
  /** True/false when known from Fleet; null when only in the local library. */
  hasQaFeedback: boolean | null;
  /** Writer notes from Fleet revision versions (resubmission_notes). */
  writerNotes: string | null;
};

export type OffboardingUserTasksPdfInput = {
  generatedAtIso: string;
  user: {
    userId: string;
    displayName: string;
    email: string | null;
  };
  tasks: OffboardingUserTasksPdfRow[];
  /** When the task list was truncated, total before limiting (combined report). */
  totalTaskCount?: number;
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

function formatQaReviewedLabel(hasQaFeedback: boolean | null): string {
  if (hasQaFeedback === true) return "Yes";
  if (hasQaFeedback === false) return "No";
  return "—";
}

function buildTaskHtml(task: OffboardingUserTasksPdfRow, index: number): string {
  const label = task.taskKey ?? task.taskId ?? "Task";
  const taskTitle =
    task.taskId || task.taskKey
      ? fleetDashboardTaskLinkHtml(task.taskId ?? task.taskKey ?? label, label, escapeHtml)
      : escapeHtml(label);
  return `<article class="task">
  <div class="task-head">
    <strong>${index + 1}. ${taskTitle}</strong>
  </div>
  <table class="meta-table">
    <tr><th>Project</th><td>${escapeHtml(task.project ?? "—")}</td></tr>
    <tr><th>Environment</th><td>${escapeHtml(task.environment ?? "—")}</td></tr>
    <tr><th>Lifecycle</th><td>${escapeHtml(task.lifecycleStage ?? "—")}</td></tr>
    <tr><th>QA reviewed</th><td>${escapeHtml(formatQaReviewedLabel(task.hasQaFeedback))}</td></tr>
    <tr><th>Created</th><td>${escapeHtml(formatDate(task.createdAtIso))}</td></tr>
  </table>
  <h3>Prompt</h3>
  <pre class="prompt">${escapeHtml(task.prompt)}</pre>
  ${
    task.writerNotes?.trim()
      ? `<h3>Writer notes</h3>
  <pre class="prompt writer-notes">${escapeHtml(task.writerNotes.trim())}</pre>`
      : ""
  }
</article>`;
}

export function buildOffboardingUserTasksReportHtml(
  input: OffboardingUserTasksPdfInput,
): string {
  const generatedText = formatDate(input.generatedAtIso);
  const userLine = [
    input.user.displayName,
    input.user.email,
    `user_id: ${input.user.userId}`,
  ]
    .filter(Boolean)
    .join(" · ");
  const totalTaskCount = input.totalTaskCount ?? input.tasks.length;
  const taskCountNote =
    totalTaskCount > input.tasks.length
      ? `<br />Showing ${input.tasks.length} most recent of ${totalTaskCount} tasks`
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Offboarding tasks — ${escapeHtml(input.user.displayName)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { color: #18181b; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 10.5pt; line-height: 1.45; margin: 0; padding: 10mm 12mm; }
  h1 { font-size: 18pt; margin: 0 0 5pt; }
  h2 { border-bottom: 1px solid #e4e4e7; font-size: 12pt; margin: 16pt 0 8pt; padding-bottom: 4pt; }
  h3 { color: #52525b; font-size: 9pt; margin: 8pt 0 4pt; text-transform: uppercase; letter-spacing: 0.04em; }
  p { margin: 6pt 0; }
  code { background: #f4f4f5; border-radius: 3px; font-size: 8.5pt; padding: 1px 4px; }
  .meta { color: #52525b; font-size: 9.5pt; margin-bottom: 14pt; }
  .task { border: 1px solid #e4e4e7; border-radius: 7px; margin: 0 0 12pt; padding: 10pt 12pt; page-break-inside: avoid; }
  .task-head { margin-bottom: 8pt; }
  .meta-table { border-collapse: collapse; font-size: 9.5pt; margin: 0 0 6pt; width: 100%; }
  .meta-table th { color: #71717a; font-weight: 600; padding: 3pt 8pt 3pt 0; text-align: left; vertical-align: top; width: 22%; }
  .meta-table td { padding: 3pt 0; vertical-align: top; }
  a { color: #1d4ed8; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .prompt { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 5px; color: #27272a; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 8.5pt; line-height: 1.35; margin: 0; max-height: none; max-width: 100%; overflow: visible; overflow-wrap: anywhere; padding: 8pt; white-space: pre-wrap; word-break: break-word; }
  .writer-notes { background: #fafafa; border-color: #d4d4d8; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>Tasks</h1>
  <p class="meta">${escapeHtml(userLine)}<br />Generated: ${escapeHtml(generatedText)}${taskCountNote}</p>
  <h2>Tasks</h2>
  ${
    input.tasks.length > 0
      ? input.tasks.map((task, i) => buildTaskHtml(task, i)).join("\n")
      : "<p>No tasks found for this user in the local library or saved Fleet export.</p>"
  }
  <p class="hint">Use your browser&rsquo;s print dialog and choose <strong>Save as PDF</strong>.</p>
</body>
</html>`;
}

export function downloadOffboardingUserTasksPdf(
  input: OffboardingUserTasksPdfInput,
): void {
  const html = buildOffboardingUserTasksReportHtml(input);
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
