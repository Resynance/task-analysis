import {
  authenticityTaskCreatedAtMs,
  buildUserTaskAuthenticityReportHtml,
  sortAuthenticityTasksNewestFirst,
  type UserTaskAuthenticityPdfInput,
} from "@/lib/user-task-authenticity-pdf";
import type { OffboardingPangramAuthenticityTask } from "@/lib/offboarding-review-authenticity-types";
import { offboardingPangramTaskAiScore } from "@/lib/offboarding-review-authenticity-types";

type Risk = "low" | "medium" | "high";

export type OffboardingAuthenticityPdfInput = {
  generatedAtIso: string;
  provider: "pangram";
  summary: {
    total: number;
    highProbabilityScore: number;
    aiGeneratedHighProbabilityCount: number;
    overallRisk: Risk;
    rationale: string;
  };
  tasks: OffboardingPangramAuthenticityTask[];
};

export function isOffboardingAuthenticityPdfInput(
  report: UserTaskAuthenticityPdfInput | OffboardingAuthenticityPdfInput,
): report is OffboardingAuthenticityPdfInput {
  return "provider" in report && report.provider === "pangram";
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

function formatFraction(value: number | null): string {
  if (value == null || !Number.isFinite(value)) return "—";
  return `${Math.round(value * 100)}%`;
}

function riskClass(risk: Risk): string {
  if (risk === "high") return "risk-high";
  if (risk === "medium") return "risk-medium";
  return "risk-low";
}

function riskFromScore(score: number): Risk {
  if (score >= 70) return "high";
  if (score >= 40) return "medium";
  return "low";
}

function countTasksByRating(tasks: OffboardingPangramAuthenticityTask[]): Record<Risk, number> {
  const counts: Record<Risk, number> = { low: 0, medium: 0, high: 0 };
  for (const task of tasks) {
    counts[riskFromScore(offboardingPangramTaskAiScore(task))] += 1;
  }
  return counts;
}

function buildRatingSummaryHtml(input: OffboardingAuthenticityPdfInput): string {
  const counts = countTasksByRating(input.tasks);
  const total = input.tasks.length;
  const threshold = input.summary.highProbabilityScore;

  const cards = (["high", "medium", "low"] as const)
    .map((risk) => {
      const label =
        risk === "high"
          ? `High (≥${threshold})`
          : risk === "medium"
            ? "Medium (40–69)"
            : "Low (<40)";
      return `<div class="rating-card ${riskClass(risk)}">
        <span class="rating-label">${escapeHtml(label)}</span>
        <span class="rating-count">${counts[risk]}</span>
      </div>`;
    })
    .join("");

  return `<section class="rating-summary-section">
    <h2>Rating summary</h2>
    <p class="meta">${total} task${total === 1 ? "" : "s"} reviewed · Pangram AI-generated fraction bands: low &lt;40%, medium 40–69%, high ≥${threshold}%</p>
    <div class="rating-summary">${cards}</div>
    <p><strong>Overall:</strong> ${escapeHtml(input.summary.overallRisk)} — ${escapeHtml(input.summary.rationale)}</p>
  </section>`;
}

function buildTaskHtml(task: OffboardingPangramAuthenticityTask): string {
  const aiScore = offboardingPangramTaskAiScore(task);
  const pangram = task.pangram;
  const signalItems = task.signals
    .map(
      (signal) =>
        `<li><strong>${escapeHtml(signal.label)}:</strong> ${signal.score}${
          signal.evidence.length > 0
            ? `<ul>${signal.evidence.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`
            : ""
        }</li>`,
    )
    .join("");

  const windowsHtml =
    pangram.topWindows.length > 0
      ? `<h3>Top AI segments</h3>
        <ul class="segment-list">${pangram.topWindows
          .map(
            (window) =>
              `<li>
                <p><strong>${escapeHtml(window.label)}</strong> (${escapeHtml(
                  window.confidence ?? "unknown confidence",
                )}, score ${Math.round(window.aiAssistanceScore * 100)}%)</p>
                <pre class="segment">${escapeHtml(window.text)}</pre>
              </li>`,
          )
          .join("")}</ul>`
      : "";

  const pangramError = pangram.error
    ? `<p class="error"><strong>Pangram error:</strong> ${escapeHtml(pangram.error)}</p>`
    : "";

  return `<section class="task">
    <div class="task-head">
      <span class="pill ${riskClass(riskFromScore(aiScore))}">${escapeHtml(
        riskFromScore(aiScore),
      )}</span>
      <code>${escapeHtml(task.id)}</code>
      <span>AI fraction score ${aiScore}</span>
      ${
        pangram.predictionShort
          ? `<span>${escapeHtml(pangram.predictionShort)}</span>`
          : ""
      }
    </div>
    <table class="meta-table">
      <tr><th>Project</th><td>${escapeHtml(task.project ?? "—")}</td></tr>
      <tr><th>Environment</th><td>${escapeHtml(task.environment ?? "—")}</td></tr>
      <tr><th>Created</th><td>${escapeHtml(formatDate(task.createdAtIso))}</td></tr>
      <tr><th>Pangram headline</th><td>${escapeHtml(pangram.headline ?? "—")}</td></tr>
      <tr><th>AI-generated</th><td>${formatFraction(pangram.fractionAi)}</td></tr>
      <tr><th>AI-assisted</th><td>${formatFraction(pangram.fractionAiAssisted)}</td></tr>
      <tr><th>Human-written</th><td>${formatFraction(pangram.fractionHuman)}</td></tr>
    </table>
    ${
      pangram.prediction
        ? `<p><strong>Prediction:</strong> ${escapeHtml(pangram.prediction)}</p>`
        : ""
    }
    ${pangramError}
    <h3>Full prompt</h3>
    <pre class="prompt">${escapeHtml(task.text)}</pre>
    <h3>Deterministic signals</h3>
    ${signalItems ? `<ul>${signalItems}</ul>` : "<p>No deterministic signals flagged.</p>"}
    ${windowsHtml}
  </section>`;
}

export function buildOffboardingAuthenticityReportHtml(
  input: OffboardingAuthenticityPdfInput,
): string {
  const generated = new Date(input.generatedAtIso);
  const generatedText = Number.isNaN(generated.getTime())
    ? input.generatedAtIso
    : generated.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });

  const sortedTasks = sortAuthenticityTasksNewestFirst(input.tasks);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Offboarding authenticity report (Pangram)</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { color: #18181b; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; font-size: 10.5pt; line-height: 1.45; margin: 0; padding: 10mm 12mm; }
  h1 { font-size: 18pt; margin: 0 0 5pt; }
  h2 { border-bottom: 1px solid #e4e4e7; font-size: 12pt; margin: 18pt 0 8pt; padding-bottom: 4pt; }
  h3 { color: #52525b; font-size: 10pt; margin: 10pt 0 5pt; text-transform: uppercase; letter-spacing: 0.04em; }
  p { margin: 6pt 0; }
  ul { margin: 4pt 0 8pt 16pt; padding: 0; }
  code { background: #f4f4f5; border-radius: 3px; font-size: 9pt; padding: 1px 4px; }
  .meta { color: #52525b; font-size: 9.5pt; margin-bottom: 14pt; }
  .rating-summary-section { margin-bottom: 16pt; }
  .rating-summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8pt; margin: 10pt 0 12pt; }
  .rating-card { align-items: center; border: 1px solid #e4e4e7; border-radius: 7px; display: flex; flex-direction: column; gap: 4pt; padding: 10pt 8pt; text-align: center; }
  .rating-label { font-size: 8.5pt; font-weight: 600; letter-spacing: 0.03em; text-transform: uppercase; }
  .rating-count { font-size: 20pt; font-weight: 700; line-height: 1; }
  .task { border: 1px solid #e4e4e7; border-radius: 7px; margin: 0 0 14pt; padding: 10pt 12pt; page-break-inside: avoid; }
  .task-head { align-items: center; display: flex; flex-wrap: wrap; gap: 6pt; margin-bottom: 8pt; }
  .meta-table { border-collapse: collapse; font-size: 9.5pt; margin: 0 0 8pt; width: 100%; }
  .meta-table th { color: #71717a; font-weight: 600; padding: 3pt 8pt 3pt 0; text-align: left; vertical-align: top; width: 22%; }
  .meta-table td { padding: 3pt 0; vertical-align: top; }
  .pill { border-radius: 999px; border: 1px solid currentColor; font-size: 8pt; padding: 2px 7px; text-transform: uppercase; }
  .risk-high { color: #be123c; }
  .risk-medium { color: #b45309; }
  .risk-low { color: #047857; }
  .error { color: #be123c; }
  .prompt { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 5px; color: #27272a; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 8.8pt; line-height: 1.35; margin: 0; padding: 8pt; white-space: pre-wrap; word-break: break-word; }
  .segment-list { list-style: none; margin: 4pt 0 8pt 0; padding: 0; }
  .segment-list li { border: 1px solid #e4e4e7; border-radius: 5px; margin: 0 0 8pt; padding: 8pt; }
  .segment-list p { margin: 0 0 6pt; }
  .segment { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 5px; color: #27272a; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 8.8pt; line-height: 1.35; margin: 0; padding: 8pt; white-space: pre-wrap; word-break: break-word; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>Offboarding authenticity report</h1>
  <p class="meta">Generated: ${escapeHtml(generatedText)} · Provider: Pangram AI detection (v3)</p>
  ${buildRatingSummaryHtml(input)}
  <h2>Task results</h2>
  ${sortedTasks.map(buildTaskHtml).join("\n")}
  <p class="hint">Use your browser's print dialog and choose <strong>Save as PDF</strong> to download a PDF file.</p>
</body>
</html>`;
}

export function downloadOffboardingAuthenticityPdf(
  input: OffboardingAuthenticityPdfInput,
): void {
  const html = buildOffboardingAuthenticityReportHtml(input);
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

export function renderOffboardingAuthenticityReportHtml(
  report: UserTaskAuthenticityPdfInput | OffboardingAuthenticityPdfInput,
): string {
  if (isOffboardingAuthenticityPdfInput(report)) {
    return buildOffboardingAuthenticityReportHtml(report);
  }
  return buildUserTaskAuthenticityReportHtml(report);
}

export { authenticityTaskCreatedAtMs };
