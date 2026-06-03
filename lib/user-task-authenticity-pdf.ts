import type { UserTaskAuthenticityTaskResult } from "@/lib/user-task-authenticity-types";

type Risk = "low" | "medium" | "high";
type AhtFeasibility = "yes" | "borderline" | "no" | "unknown";

export type UserTaskAuthenticityPdfInput = {
  generatedAtIso: string;
  summary: {
    total: number;
    highProbabilityScore: number;
    aiGeneratedHighProbabilityCount: number;
    llmSummary: {
      overall_risk: Risk;
      rationale: string;
      recommendations: string[];
    } | null;
  };
  tasks: UserTaskAuthenticityTaskResult[];
};

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function scoreText(n: number | null | undefined): string {
  return n == null ? "-" : `${Math.round(n)}`;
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

export function authenticityTaskCreatedAtMs(
  task: UserTaskAuthenticityTaskResult,
): number {
  if (task.createdAtIso) {
    const parsed = Date.parse(task.createdAtIso);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return -task.sourceIndex;
}

export function sortAuthenticityTasksNewestFirst(
  tasks: UserTaskAuthenticityTaskResult[],
): UserTaskAuthenticityTaskResult[] {
  return [...tasks].sort(
    (a, b) =>
      authenticityTaskCreatedAtMs(b) - authenticityTaskCreatedAtMs(a) ||
      a.id.localeCompare(b.id),
  );
}

function ahtText(task: UserTaskAuthenticityTaskResult): string | null {
  if (!task.aht) return null;
  return task.aht.seconds == null
    ? task.aht.raw
    : `${task.aht.raw} (${Math.round(task.aht.seconds)}s)`;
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

function taskAiScore(task: UserTaskAuthenticityTaskResult): number {
  const aiSignals = task.signals.filter((signal) => signal.kind === "ai_generated");
  return task.llm?.ai_generated ?? aiSignals[0]?.score ?? 0;
}

function countTasksByRating(tasks: UserTaskAuthenticityTaskResult[]): Record<Risk, number> {
  const counts: Record<Risk, number> = { low: 0, medium: 0, high: 0 };
  for (const task of tasks) {
    counts[riskFromScore(taskAiScore(task))] += 1;
  }
  return counts;
}

function buildRatingSummaryHtml(input: UserTaskAuthenticityPdfInput): string {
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
    <p class="meta">${total} task${total === 1 ? "" : "s"} reviewed · AI-generated score bands: low &lt;40, medium 40–69, high ≥${threshold}</p>
    <div class="rating-summary">${cards}</div>
  </section>`;
}

function modelLabel(index: number): string {
  return `Model ${String.fromCharCode(65 + index)}`;
}

function ahtFeasibilityText(
  feasibility: AhtFeasibility,
  rationale: string,
): string | null {
  const trimmedRationale = rationale.trim();
  if (feasibility === "unknown" && !trimmedRationale) return null;
  return trimmedRationale ? `${feasibility} - ${trimmedRationale}` : feasibility;
}

function ahtFeasibilityHtml(
  label: string,
  feasibility: AhtFeasibility,
  rationale: string,
  className?: string,
): string {
  const text = ahtFeasibilityText(feasibility, rationale);
  if (!text) return "";
  const classAttr = className ? ` class="${escapeHtml(className)}"` : "";
  return `<p${classAttr}><strong>${escapeHtml(label)}:</strong> ${escapeHtml(text)}</p>`;
}

function listHtml(items: string[]): string {
  if (items.length === 0) return "";
  return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function buildTaskHtml(task: UserTaskAuthenticityTaskResult): string {
  const aiSignals = task.signals.filter((signal) => signal.kind === "ai_generated");
  const aiScore = taskAiScore(task);
  const signalItems = aiSignals
    .map((signal) => {
      const evidence = listHtml(signal.evidence);
      return `<li><strong>${escapeHtml(signal.label)}:</strong> ${signal.score}${evidence}</li>`;
    })
    .join("");

  const llmScores = task.llm
    ? `<div class="scores">
        <span>AI-generated score ${scoreText(task.llm.ai_generated)}</span>
      </div>`
    : "";

  const aiDetails = task.llm?.ai_generated_rationale?.trim()
    ? `<p><strong>AI-generated rationale:</strong> ${escapeHtml(
        task.llm.ai_generated_rationale.trim(),
      )}</p>`
    : "";

  const aiEvidenceList = task.llm ? listHtml(task.llm.ai_generated_evidence) : "";
  const aiEvidence = aiEvidenceList
    ? `<p><strong>AI-generated evidence</strong></p>${aiEvidenceList}`
    : "";

  const llmRationale = task.llm
    ? `<p><strong>Consensus rationale:</strong> ${escapeHtml(task.llm.rationale)}</p>${listHtml(
        task.llm.evidence,
      )}`
    : "";
  const consensusAht = task.llm
    ? ahtFeasibilityHtml(
        "Consensus AHT feasibility",
        task.llm.aht_feasibility,
        task.llm.aht_rationale,
      )
    : "";
  const aht = ahtText(task);
  const modelDetails = task.llmReviews
    .map((review) => {
      const label = modelLabel(review.modelIndex);
      return `<div class="model-review">
        <p><strong>${label}:</strong> AI-generated score ${scoreText(review.ai_generated)}</p>
        <p>${escapeHtml(review.rationale)}</p>
        ${ahtFeasibilityHtml(
          "AHT feasibility",
          review.aht_feasibility,
          review.aht_rationale,
          "muted",
        )}
        ${
          review.ai_generated_rationale
            ? `<p class="muted">${escapeHtml(review.ai_generated_rationale)}</p>`
            : ""
        }
        ${listHtml(review.ai_generated_evidence)}
      </div>`;
    })
    .join("");

  return `<section class="task">
    <div class="task-head">
      <span class="pill ${riskClass(riskFromScore(aiScore))}">${escapeHtml(
        riskFromScore(aiScore),
      )}</span>
      <code>${escapeHtml(task.id)}</code>
      <span>AI score ${scoreText(aiScore)}</span>
      ${aht ? `<span>AHT ${escapeHtml(aht)}</span>` : ""}
    </div>
    <table class="meta-table">
      <tr><th>Project</th><td>${escapeHtml(task.project ?? "—")}</td></tr>
      <tr><th>Environment</th><td>${escapeHtml(task.environment ?? "—")}</td></tr>
      <tr><th>Created</th><td>${escapeHtml(formatDate(task.createdAtIso))}</td></tr>
    </table>
    ${llmScores}
    <h3>Full prompt</h3>
    <pre class="prompt">${escapeHtml(task.text)}</pre>
    <h3>Evidence</h3>
    ${signalItems ? `<ul>${signalItems}</ul>` : "<p>No deterministic signals flagged.</p>"}
    ${aiDetails}
    ${aiEvidence}
    ${llmRationale}
    ${consensusAht}
    ${modelDetails ? `<h3>Model Details</h3>${modelDetails}` : ""}
  </section>`;
}

export function buildUserTaskAuthenticityReportHtml(
  input: UserTaskAuthenticityPdfInput,
): string {
  const generated = new Date(input.generatedAtIso);
  const generatedText = Number.isNaN(generated.getTime())
    ? input.generatedAtIso
    : generated.toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>User task authenticity report</title>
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
  .scores { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5pt; margin: 8pt 0; }
  .scores span { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 5px; padding: 5pt; }
  .model-review { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 5px; margin: 6pt 0; padding: 7pt; }
  .muted { color: #71717a; font-size: 9.5pt; }
  .prompt { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 5px; color: #27272a; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 8.8pt; line-height: 1.35; margin: 0; padding: 8pt; white-space: pre-wrap; word-break: break-word; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>User task authenticity report</h1>
  <p class="meta">Generated: ${escapeHtml(generatedText)}</p>
  ${buildRatingSummaryHtml(input)}
  <h2>Task Results</h2>
  ${sortAuthenticityTasksNewestFirst(input.tasks).map(buildTaskHtml).join("\n")}
  <p class="hint">Use your browser's print dialog and choose <strong>Save as PDF</strong> to download a PDF file.</p>
</body>
</html>`;
}

export function downloadUserTaskAuthenticityPdf(
  input: UserTaskAuthenticityPdfInput,
): void {
  const html = buildUserTaskAuthenticityReportHtml(input);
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
