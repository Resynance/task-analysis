export type OffboardingQaProvidedFeedbackPdfRow = {
  id: number;
  createdAtIso: string | null;
  feedbackContent: string;
  isPositive: boolean;
  promptQualityRating: string | null;
  rejectionReasonLabel: string | null;
  evalTaskId: string | null;
  taskKey: string | null;
  taskLifecycleStatus: string | null;
  projectLabel: string | null;
  taskScenarioId: number | null;
  scenarioTitle: string | null;
  userStory: string | null;
  taskPrompt: string | null;
  /** null when task history could not be loaded from Fleet. */
  hasLaterFeedbackFromOthers: boolean | null;
  ingestStatus: "ingested" | "missing";
};

export type OffboardingQaProvidedFeedbackPdfInput = {
  generatedAtIso: string;
  fetchedAtIso: string;
  user: {
    userId: string;
    displayName: string;
    email: string | null;
  };
  summary: {
    feedbackCount: number;
    approvedCount: number;
    rejectedCount: number;
    ingestedCount: number;
    missingCount: number;
  };
  feedback: OffboardingQaProvidedFeedbackPdfRow[];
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

function formatLaterFeedbackLabel(value: boolean | null): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "—";
}

function buildFeedbackHtml(row: OffboardingQaProvidedFeedbackPdfRow, index: number): string {
  const verdict = row.isPositive ? "Approved" : "Revision requested";
  const verdictClass = row.isPositive ? "verdict-approved" : "verdict-rejected";
  const taskLabel = row.taskKey ?? row.evalTaskId ?? "—";
  const metaRows = [
    ["Verdict", verdict],
    ["Created", formatDate(row.createdAtIso)],
    ["Task", taskLabel],
    ["Lifecycle", row.taskLifecycleStatus ?? "—"],
    ["Project", row.projectLabel ?? "—"],
    ["Later feedback from others", formatLaterFeedbackLabel(row.hasLaterFeedbackFromOthers)],
    ["Local ingest", row.ingestStatus === "ingested" ? "Ingested" : "Missing"],
    ...(row.promptQualityRating ? [["Quality rating", row.promptQualityRating] as const] : []),
    ...(row.rejectionReasonLabel ? [["Rejection reason", row.rejectionReasonLabel] as const] : []),
    ...(row.scenarioTitle ? [["Scenario", row.scenarioTitle] as const] : []),
    ...(row.taskScenarioId != null ? [["Scenario id", String(row.taskScenarioId)] as const] : []),
  ];

  const metaTable = metaRows
    .map(
      ([label, value]) =>
        `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}</td></tr>`,
    )
    .join("\n");

  const userStoryBlock = row.userStory?.trim()
    ? `<h4>User story</h4>
  <pre class="user-story">${escapeHtml(row.userStory.trim())}</pre>`
    : "";

  const taskPromptBlock = row.taskPrompt?.trim()
    ? `<h4>Task prompt</h4>
  <pre class="task-prompt">${escapeHtml(row.taskPrompt.trim())}</pre>`
    : "";

  return `<article class="feedback-item">
  <div class="feedback-head">
    <strong>${index + 1}. QA #${row.id}</strong>
    <span class="verdict ${verdictClass}">${escapeHtml(verdict)}</span>
  </div>
  <table class="meta-table">${metaTable}</table>
  ${userStoryBlock}
  ${taskPromptBlock}
  <h4>Feedback</h4>
  <pre class="feedback-body">${escapeHtml(row.feedbackContent)}</pre>
</article>`;
}

export function buildOffboardingQaProvidedFeedbackReportHtml(
  input: OffboardingQaProvidedFeedbackPdfInput,
): string {
  const userLine = [
    input.user.displayName,
    input.user.email,
    `user_id: ${input.user.userId}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const summaryLine = [
    `${input.summary.feedbackCount} total`,
    `${input.summary.approvedCount} approved`,
    `${input.summary.rejectedCount} rejected`,
    `${input.summary.ingestedCount} ingested locally`,
    `${input.summary.missingCount} missing locally`,
  ].join(" · ");

  const feedbackHtml = input.feedback
    .map((row, index) => buildFeedbackHtml(row, index))
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>QA feedback — ${escapeHtml(input.user.displayName)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { color: #18181b; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 10.5pt; line-height: 1.45; margin: 0; padding: 10mm 12mm; }
  h1 { font-size: 18pt; margin: 0 0 5pt; }
  h2 { border-bottom: 1px solid #e4e4e7; font-size: 12pt; margin: 16pt 0 8pt; padding-bottom: 4pt; }
  h4 { color: #52525b; font-size: 9pt; margin: 8pt 0 4pt; text-transform: uppercase; letter-spacing: 0.04em; }
  p { margin: 6pt 0; }
  .meta { color: #52525b; font-size: 9.5pt; margin-bottom: 14pt; }
  .summary { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 6px; font-size: 9.5pt; margin: 0 0 14pt; padding: 8pt 10pt; }
  .feedback-item { border: 1px solid #e4e4e7; border-radius: 7px; margin: 0 0 12pt; padding: 10pt 12pt; page-break-inside: avoid; }
  .feedback-head { align-items: center; display: flex; gap: 8pt; justify-content: space-between; margin-bottom: 8pt; }
  .verdict { border-radius: 999px; font-size: 8.5pt; font-weight: 600; padding: 2pt 8pt; }
  .verdict-approved { background: #ecfdf5; color: #047857; }
  .verdict-rejected { background: #fffbeb; color: #b45309; }
  .meta-table { border-collapse: collapse; font-size: 9.5pt; margin: 0 0 6pt; width: 100%; }
  .meta-table th { color: #71717a; font-weight: 600; padding: 3pt 8pt 3pt 0; text-align: left; vertical-align: top; width: 24%; }
  .meta-table td { padding: 3pt 0; vertical-align: top; }
  .feedback-body, .user-story, .task-prompt { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 5px; color: #27272a; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 8.5pt; line-height: 1.35; margin: 0; max-height: none; overflow: visible; padding: 8pt; white-space: pre-wrap; word-break: break-word; }
  .user-story { background: #f8fafc; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>QA feedback</h1>
  <p class="meta">${escapeHtml(userLine)}<br />Fleet data fetched: ${escapeHtml(formatDate(input.fetchedAtIso))}<br />Report generated: ${escapeHtml(formatDate(input.generatedAtIso))}</p>
  <p class="summary">${escapeHtml(summaryLine)}</p>
  <h2>All feedback (${input.feedback.length})</h2>
  ${feedbackHtml}
  <p class="hint">Use your browser&rsquo;s print dialog and choose <strong>Save as PDF</strong>.</p>
</body>
</html>`;
}

export function downloadOffboardingQaProvidedFeedbackPdf(
  input: OffboardingQaProvidedFeedbackPdfInput,
): void {
  const html = buildOffboardingQaProvidedFeedbackReportHtml(input);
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
