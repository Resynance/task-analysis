import { fleetDashboardTaskLinkHtml } from "@/lib/fleet-expert-profile-url";
import { OFFBOARDING_HIGH_REJECTION_MAX_TASKS } from "@/lib/offboarding-review-shared";
import type { OffboardingHighRejectionReport } from "@/lib/offboarding-review-high-rejection-types";

export type OffboardingHighRejectionPdfInput = {
  generatedAtIso: string;
  user: {
    userId: string;
    displayName: string;
    email: string | null;
  };
  flagReason: string | null;
  report: OffboardingHighRejectionReport;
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

function formatPercent(value: number | null): string {
  return value == null ? "—" : `${value}%`;
}

export function buildOffboardingHighRejectionReportHtml(
  input: OffboardingHighRejectionPdfInput,
): string {
  const { report, user } = input;
  const metrics = report.metrics;
  const userLine = [
    user.displayName,
    user.email ? ` · ${user.email}` : "",
    ` · ${user.userId}`,
  ].join("");

  const reasonRows = metrics.rejectionReasonBreakdown
    .map(
      (row) =>
        `<tr><td>${escapeHtml(row.reason)}</td><td class="num">${row.count}</td></tr>`,
    )
    .join("");

  const taskRows = metrics.tasks
    .filter((task) => task.rejectedCount > 0 || task.approvedCount > 0)
    .map((task) => {
      const reasonParts = [
        ...task.rejectionReasons,
        ...task.rejectionContextNotes.map((note) => `[No reason] ${note}`),
      ];
      const reasons =
        reasonParts.length > 0 ? reasonParts.map(escapeHtml).join("<br />") : "—";
      return `<tr>
        <td>${fleetDashboardTaskLinkHtml(task.taskId, task.taskKey, escapeHtml)}</td>
        <td>${escapeHtml(task.lifecycleStatus ?? "—")}</td>
        <td>${escapeHtml(task.projectName ?? task.envKey ?? "—")}</td>
        <td class="num">${task.approvedCount}</td>
        <td class="num">${task.rejectedCount}</td>
        <td class="num">${formatPercent(task.rejectionRatePercent)}</td>
        <td>${reasons}</td>
      </tr>`;
    })
    .join("");

  const analysisSection = report.analysis
    ? `<section class="analysis">
        <h2>Analysis</h2>
        <p>${escapeHtml(report.analysis.overallSummary)}</p>
        ${
          report.analysis.patterns.length > 0
            ? `<h3>Patterns</h3><ul>${report.analysis.patterns
                .map((item) => `<li>${escapeHtml(item)}</li>`)
                .join("")}</ul>`
            : ""
        }
        ${
          report.analysis.coachingNotes.length > 0
            ? `<h3>Coaching notes</h3><ul>${report.analysis.coachingNotes
                .map((item) => `<li>${escapeHtml(item)}</li>`)
                .join("")}</ul>`
            : ""
        }
      </section>`
    : `<p class="muted">No LLM analysis (no revision-requested QA reviews in sample).</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>High task rejection report</title>
<style>
  body { color: #18181b; font-family: Georgia, "Times New Roman", serif; font-size: 11pt; line-height: 1.45; margin: 24pt; }
  h1 { font-size: 18pt; margin: 0 0 8pt; }
  h2 { font-size: 13pt; margin: 18pt 0 8pt; }
  h3 { color: #52525b; font-size: 10pt; margin: 12pt 0 6pt; text-transform: uppercase; letter-spacing: 0.03em; }
  .meta, .muted { color: #52525b; font-size: 9.5pt; }
  .summary { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 6px; margin: 12pt 0; padding: 10pt 12pt; }
  .summary p { margin: 4pt 0; }
  table { border-collapse: collapse; font-size: 9.5pt; margin: 8pt 0 14pt; width: 100%; }
  th, td { border: 1px solid #d4d4d8; padding: 5pt 6pt; text-align: left; vertical-align: top; }
  th { background: #f4f4f5; font-size: 8.5pt; text-transform: uppercase; }
  td.num { text-align: right; white-space: nowrap; }
  a { color: #1d4ed8; text-decoration: none; }
  a:hover { text-decoration: underline; }
  .analysis { border: 1px solid #ddd6fe; border-radius: 6px; margin: 12pt 0; padding: 10pt 12pt; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>High task rejection report</h1>
  <p class="meta">${escapeHtml(userLine)}<br />Generated: ${escapeHtml(formatDate(input.generatedAtIso))}</p>
  ${
    input.flagReason
      ? `<p class="meta"><strong>Flag reason:</strong> ${escapeHtml(input.flagReason)}</p>`
      : ""
  }
  <section class="summary">
    <p><strong>Aggregate rejection rate:</strong> ${formatPercent(metrics.rejectionRatePercent)} (${metrics.rejectedCount} rejected / ${metrics.classifiedFeedbackCount} classified QA reviews)</p>
    <p><strong>Tasks analyzed:</strong> ${metrics.taskCount} (up to ${OFFBOARDING_HIGH_REJECTION_MAX_TASKS}, any lifecycle)${
      report.flaggedTaskCount > 0
        ? ` · ${report.flaggedTaskCount} flagged task${report.flaggedTaskCount === 1 ? "" : "s"} prioritized`
        : ""
    }</p>
    <p><strong>Tasks with revision requests:</strong> ${metrics.tasksWithRejectionCount}</p>
  </section>
  ${
    reasonRows
      ? `<h2>Rejection reasons</h2><table><thead><tr><th>Reason</th><th>Count</th></tr></thead><tbody>${reasonRows}</tbody></table>`
      : ""
  }
  ${
    taskRows
      ? `<h2>Per-task QA outcomes</h2><table><thead><tr><th>Task</th><th>Lifecycle</th><th>Project / env</th><th>Approved</th><th>Rejected</th><th>Rate</th><th>Reasons / context</th></tr></thead><tbody>${taskRows}</tbody></table>`
      : ""
  }
  ${analysisSection}
  <p class="hint">Use your browser&rsquo;s print dialog and choose <strong>Save as PDF</strong>.</p>
</body>
</html>`;
}

export function downloadOffboardingHighRejectionPdf(
  input: OffboardingHighRejectionPdfInput,
): void {
  const html = buildOffboardingHighRejectionReportHtml(input);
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
