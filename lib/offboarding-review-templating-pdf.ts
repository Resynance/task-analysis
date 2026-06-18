import type { OffboardingReviewTemplatingSnapshot } from "@/lib/offboarding-review-shared";
import {
  groupTasksByOpeningTemplate,
  isSuspectedTemplatedTask,
  OFFBOARDING_TEMPLATING_SUSPECTED_GROUP_MIN,
  OFFBOARDING_TEMPLATING_SUSPECTED_OVERLAP_MIN,
  templatingSignalScore,
} from "@/lib/offboarding-review-templating-shared";
import { sortAuthenticityTasksNewestFirst } from "@/lib/user-task-authenticity-pdf";
import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";
import { fleetDashboardTaskLinkHtml } from "@/lib/fleet-expert-profile-url";

export type OffboardingTemplatingTemplateGroup = {
  key: string;
  preview: string;
  taskIds: string[];
  count: number;
};

export type OffboardingTemplatingPdfInput = {
  generatedAtIso: string;
  displayName: string | null;
  summary: OffboardingReviewTemplatingSnapshot;
  templateGroups: OffboardingTemplatingTemplateGroup[];
  tasks: UserTaskAuthenticityTaskResult[];
};

export function buildOffboardingTemplatingPdfInput(input: {
  tasks: UserTaskAuthenticityTaskResult[];
  summary: OffboardingReviewTemplatingSnapshot;
  displayName?: string | null;
  generatedAtIso?: string;
}): OffboardingTemplatingPdfInput {
  const tasks = sortAuthenticityTasksNewestFirst(input.tasks);
  return {
    generatedAtIso: input.generatedAtIso ?? input.summary.checkedAtIso ?? new Date().toISOString(),
    displayName: input.displayName ?? null,
    summary: input.summary,
    templateGroups: groupTasksByOpeningTemplate(tasks),
    tasks,
  };
}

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
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return iso;
  return new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(parsed));
}

function listHtml(items: string[]): string {
  if (items.length === 0) return "";
  return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function buildSummaryHtml(input: OffboardingTemplatingPdfInput): string {
  const summary = input.summary;
  const cards = [
    { label: "Tasks scanned", value: summary.taskCount },
    { label: "Suspected templated", value: summary.suspectedTaskCount },
    { label: "Shared openings", value: summary.templateGroupCount },
    {
      label: "Largest template group",
      value: summary.maxTemplateGroupSize ?? "—",
    },
    {
      label: "Max pairwise overlap",
      value:
        summary.maxPairwiseOverlapPercent != null
          ? `${summary.maxPairwiseOverlapPercent}%`
          : "—",
    },
  ]
    .map(
      (card) => `<div class="summary-card">
        <span class="summary-label">${escapeHtml(card.label)}</span>
        <span class="summary-count">${escapeHtml(String(card.value))}</span>
      </div>`,
    )
    .join("");

  return `<section class="summary-section">
    <h2>Summary</h2>
    <p class="meta">${summary.taskCount} production task${summary.taskCount === 1 ? "" : "s"} scanned · flags: shared opening ≥${OFFBOARDING_TEMPLATING_SUSPECTED_GROUP_MIN}, overlap ≥${OFFBOARDING_TEMPLATING_SUSPECTED_OVERLAP_MIN}%</p>
    <div class="summary-grid">${cards}</div>
  </section>`;
}

function buildTemplateGroupsHtml(groups: OffboardingTemplatingTemplateGroup[]): string {
  if (groups.length === 0) {
    return `<section><h2>Shared opening templates</h2><p class="muted">No multi-task shared openings detected.</p></section>`;
  }
  const items = groups
    .map(
      (group) => `<article class="group-card">
        <p><strong>${group.count} tasks</strong> share this opening pattern</p>
        <p class="muted"><code>${escapeHtml(group.key)}</code></p>
        <p>${escapeHtml(group.preview)}</p>
        <p class="muted">Task ids: ${group.taskIds
          .map((id) => fleetDashboardTaskLinkHtml(id, id, escapeHtml))
          .join(", ")}</p>
      </article>`,
    )
    .join("");
  return `<section><h2>Shared opening templates</h2>${items}</section>`;
}

function buildTaskHtml(task: UserTaskAuthenticityTaskResult): string {
  const suspected = isSuspectedTemplatedTask(task);
  const templatedSignal = task.signals.find((signal) => signal.kind === "templated");
  const similarSignal = task.signals.find((signal) => signal.kind === "similar");
  const signalItems = [templatedSignal, similarSignal]
    .filter((signal): signal is NonNullable<typeof signal> => signal != null)
    .map((signal) => {
      const evidence = listHtml(signal.evidence);
      return `<li><strong>${escapeHtml(signal.label)}:</strong> ${signal.score}${evidence}</li>`;
    })
    .join("");

  const neighbor = task.nearestNeighbor
    ? `<p><strong>Nearest neighbor:</strong> ${fleetDashboardTaskLinkHtml(
        task.nearestNeighbor.id,
        `${task.nearestNeighbor.id} (${task.nearestNeighbor.score}% overlap)`,
        escapeHtml,
      )}</p>`
    : "";

  return `<section class="task ${suspected ? "task-suspected" : ""}">
    <div class="task-head">
      <span class="pill ${suspected ? "pill-suspected" : "pill-clear"}">${suspected ? "Suspected" : "Clear"}</span>
      <code>${fleetDashboardTaskLinkHtml(task.id, task.id, escapeHtml)}</code>
      <span>Template group size ${task.templateGroupSize}</span>
      <span>Signal score ${templatingSignalScore(task)}</span>
    </div>
    <table class="meta-table">
      <tr><th>Project</th><td>${escapeHtml(task.project ?? "—")}</td></tr>
      <tr><th>Environment</th><td>${escapeHtml(task.environment ?? "—")}</td></tr>
      <tr><th>Created</th><td>${escapeHtml(formatDate(task.createdAtIso))}</td></tr>
    </table>
    ${neighbor}
    <h3>Full prompt</h3>
    <pre class="prompt">${escapeHtml(task.text)}</pre>
    <h3>Signals</h3>
    ${signalItems ? `<ul>${signalItems}</ul>` : "<p class=\"muted\">No templating or similarity signals flagged.</p>"}
  </section>`;
}

export function buildOffboardingTemplatingReportHtml(
  input: OffboardingTemplatingPdfInput,
): string {
  const generated = new Date(input.generatedAtIso);
  const generatedText = Number.isNaN(generated.getTime())
    ? input.generatedAtIso
    : generated.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
  const subject = input.displayName?.trim() || "User";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Templating analysis report</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { color: #18181b; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 10.5pt; line-height: 1.45; margin: 0; padding: 10mm 12mm; }
  h1 { font-size: 18pt; margin: 0 0 5pt; }
  h2 { border-bottom: 1px solid #e4e4e7; font-size: 12pt; margin: 18pt 0 8pt; padding-bottom: 4pt; }
  h3 { color: #52525b; font-size: 10pt; margin: 10pt 0 5pt; text-transform: uppercase; letter-spacing: 0.04em; }
  p { margin: 6pt 0; }
  ul { margin: 4pt 0 8pt 16pt; padding: 0; }
  code { background: #f4f4f5; border-radius: 3px; font-size: 9pt; padding: 1px 4px; }
  a { color: #1d4ed8; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .meta { color: #52525b; font-size: 9.5pt; margin-bottom: 14pt; }
  .muted { color: #71717a; font-size: 9.5pt; }
  .summary-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8pt; margin: 10pt 0 12pt; }
  .summary-card { align-items: center; border: 1px solid #e4e4e7; border-radius: 7px; display: flex; flex-direction: column; gap: 4pt; padding: 10pt 8pt; text-align: center; }
  .summary-label { font-size: 8.5pt; font-weight: 600; letter-spacing: 0.03em; text-transform: uppercase; }
  .summary-count { font-size: 18pt; font-weight: 700; line-height: 1; }
  .group-card { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 7px; margin: 0 0 10pt; padding: 10pt 12pt; page-break-inside: avoid; }
  .task { border: 1px solid #e4e4e7; border-radius: 7px; margin: 0 0 14pt; padding: 10pt 12pt; page-break-inside: avoid; }
  .task-suspected { border-color: #f59e0b; }
  .task-head { align-items: center; display: flex; flex-wrap: wrap; gap: 6pt; margin-bottom: 8pt; }
  .meta-table { border-collapse: collapse; font-size: 9.5pt; margin: 0 0 8pt; width: 100%; }
  .meta-table th { color: #71717a; font-weight: 600; padding: 3pt 8pt 3pt 0; text-align: left; vertical-align: top; width: 22%; }
  .meta-table td { padding: 3pt 0; vertical-align: top; }
  .pill { border-radius: 999px; border: 1px solid currentColor; font-size: 8pt; padding: 2px 7px; text-transform: uppercase; }
  .pill-suspected { color: #b45309; }
  .pill-clear { color: #047857; }
  .prompt { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 5px; color: #27272a; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 8.8pt; line-height: 1.35; margin: 0; padding: 8pt; white-space: pre-wrap; word-break: break-word; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>Templating analysis report</h1>
  <p class="meta">${escapeHtml(subject)} · Generated: ${escapeHtml(generatedText)}</p>
  ${buildSummaryHtml(input)}
  ${buildTemplateGroupsHtml(input.templateGroups)}
  <h2>Task results</h2>
  ${input.tasks.map(buildTaskHtml).join("\n")}
  <p class="hint">Use your browser's print dialog and choose <strong>Save as PDF</strong> to download a PDF file.</p>
</body>
</html>`;
}

export function downloadOffboardingTemplatingPdf(input: OffboardingTemplatingPdfInput): void {
  const html = buildOffboardingTemplatingReportHtml(input);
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
