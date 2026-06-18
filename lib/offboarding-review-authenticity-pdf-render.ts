import {
  authenticityTaskCreatedAtMs,
  buildUserTaskAuthenticityReportHtml,
  sortAuthenticityTasksNewestFirst,
  type UserTaskAuthenticityPdfInput,
} from "@/lib/user-task-authenticity-pdf";
import type { OffboardingAuthenticityTask } from "@/lib/offboarding-review-authenticity-types";
import {
  offboardingAuthenticityTaskAiScore,
  offboardingPangramTaskAiScore,
} from "@/lib/offboarding-review-authenticity-summary";
import type { UserTaskAuthenticityPdfInput } from "@/lib/user-task-authenticity-pdf";
import {
  OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS,
  OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS,
} from "@/lib/offboarding-review-shared";
import {
  TASK_LIFECYCLE_UNSET_QUERY,
  taskLifecycleFilterShortLabel,
} from "@/lib/task-lifecycle-filter";
import { fleetDashboardTaskLinkHtml } from "@/lib/fleet-expert-profile-url";

type Risk = "low" | "medium" | "high";

export type OffboardingAuthenticityReportVariant = "standard" | "extended" | "pangram_writer";

export type OffboardingAuthenticityPdfInput = {
  generatedAtIso: string;
  provider: "openrouter" | "pangram" | "pangram+openrouter";
  reportVariant?: OffboardingAuthenticityReportVariant;
  llmModel?: string | null;
  pangramWriterMeta?: {
    usedProductionOnly: boolean;
    maxTasks: number;
  };
  summary: {
    total: number;
    highProbabilityScore: number;
    aiGeneratedHighProbabilityCount: number;
    overallRisk: Risk;
    rationale: string;
    llmSummary?: UserTaskAuthenticityPdfInput["summary"]["llmSummary"];
  };
  tasks: OffboardingAuthenticityTask[];
};

export function isOffboardingAuthenticityPdfInput(
  report: UserTaskAuthenticityPdfInput | OffboardingAuthenticityPdfInput,
): report is OffboardingAuthenticityPdfInput {
  return (
    "provider" in report &&
    (report.provider === "openrouter" ||
      report.provider === "pangram" ||
      report.provider === "pangram+openrouter")
  );
}

function escapeHtml(value: string | null | undefined): string {
  if (value == null) return "";
  return String(value)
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

function countTasksByRating(
  tasks: OffboardingAuthenticityTask[],
  input: OffboardingAuthenticityPdfInput,
): Record<Risk, number> {
  const counts: Record<Risk, number> = { low: 0, medium: 0, high: 0 };
  const usePangramScore = input.reportVariant === "pangram_writer";
  for (const task of tasks) {
    const score = usePangramScore
      ? offboardingPangramTaskAiScore(task)
      : offboardingAuthenticityTaskAiScore(task);
    counts[riskFromScore(score)] += 1;
  }
  return counts;
}

function buildRatingSummaryHtml(input: OffboardingAuthenticityPdfInput): string {
  const counts = countTasksByRating(input.tasks, input);
  const total = input.tasks.length;
  const threshold = input.summary.highProbabilityScore;
  const isPangramWriter = input.reportVariant === "pangram_writer";
  const scoreBandLabel = isPangramWriter
    ? "Pangram AI-generated score bands"
    : "LLM AI-generated score bands";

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
    <p class="meta">${total} task${total === 1 ? "" : "s"} reviewed · ${escapeHtml(scoreBandLabel)}: low &lt;40, medium 40–69, high ≥${threshold}</p>
    <div class="rating-summary">${cards}</div>
    <p><strong>Overall:</strong> ${escapeHtml(input.summary.overallRisk)} — ${escapeHtml(input.summary.rationale)}</p>
  </section>`;
}

function scoreText(n: number | null | undefined): string {
  return n == null ? "—" : `${Math.round(n)}`;
}

function listHtml(items: string[]): string {
  if (items.length === 0) return "";
  return `<ul>${items.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>`;
}

function buildLlmTaskSections(task: OffboardingAuthenticityTask): string {
  if (!task.llm) return "";

  const aiDetails = task.llm.ai_generated_rationale?.trim()
    ? `<p><strong>LLM AI-generated rationale:</strong> ${escapeHtml(
        task.llm.ai_generated_rationale.trim(),
      )}</p>`
    : "";
  const aiEvidence = task.llm.ai_generated_evidence?.length
    ? `<p><strong>LLM AI-generated evidence</strong></p>${listHtml(task.llm.ai_generated_evidence)}`
    : "";
  const llmRationale = task.llm.rationale?.trim()
    ? `<p><strong>LLM rationale:</strong> ${escapeHtml(task.llm.rationale.trim())}</p>${listHtml(task.llm.evidence ?? [])}`
    : "";

  if (!llmRationale && !aiDetails && !aiEvidence) return "";

  return `<h3>LLM review (${scoreText(task.llm.ai_generated)} AI-generated score)</h3>
    ${llmRationale}
    ${aiDetails}
    ${aiEvidence}`;
}

function buildPrimaryPangramSections(task: OffboardingAuthenticityTask): string {
  const pangram = task.pangram;
  if (!pangram) return "";

  const windowsHtml =
    pangram.topWindows?.length
      ? `<h3>Top AI segments</h3>
        <ul class="segment-list">${pangram.topWindows
          .map(
            (window) =>
              `<li>
                <p><strong>${escapeHtml(window.label)}</strong> (${escapeHtml(
                  window.confidence ?? "unknown confidence",
                )}, score ${Math.round((window.aiAssistanceScore ?? 0) * 100)}%)</p>
                ${window.text?.trim() ? `<pre class="segment">${escapeHtml(window.text)}</pre>` : ""}
              </li>`,
          )
          .join("")}</ul>`
      : "";

  const pangramError = pangram.error
    ? `<p class="error"><strong>Pangram error:</strong> ${escapeHtml(pangram.error)}</p>`
    : "";

  return `<h3>Pangram analysis</h3>
    <table class="meta-table">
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
    ${windowsHtml}`;
}

function buildLegacyPangramSections(task: OffboardingAuthenticityTask): string {
  const pangram = task.pangram;
  if (!pangram) return "";

  const windowsHtml =
    pangram.topWindows?.length
      ? `<h3>Top AI segments (legacy Pangram)</h3>
        <ul class="segment-list">${pangram.topWindows
          .map(
            (window) =>
              `<li>
                <p><strong>${escapeHtml(window.label)}</strong> (${escapeHtml(
                  window.confidence ?? "unknown confidence",
                )}, score ${Math.round((window.aiAssistanceScore ?? 0) * 100)}%)</p>
                ${window.text?.trim() ? `<pre class="segment">${escapeHtml(window.text)}</pre>` : ""}
              </li>`,
          )
          .join("")}</ul>`
      : "";

  const pangramError = pangram.error
    ? `<p class="error"><strong>Pangram error:</strong> ${escapeHtml(pangram.error)}</p>`
    : "";

  return `<h3>Legacy Pangram analysis</h3>
    <table class="meta-table">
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
    ${windowsHtml}`;
}

function formatLifecycleStatus(status: string | null | undefined): string {
  const trimmed = status?.trim();
  if (!trimmed) {
    return taskLifecycleFilterShortLabel(TASK_LIFECYCLE_UNSET_QUERY);
  }
  return taskLifecycleFilterShortLabel(trimmed);
}

function buildTaskHtml(
  task: OffboardingAuthenticityTask,
  options: { showLifecycle: boolean; pangramPrimary: boolean },
): string {
  const reportScore = options.pangramPrimary
    ? offboardingPangramTaskAiScore(task)
    : offboardingAuthenticityTaskAiScore(task);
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

  const llmSection = options.pangramPrimary ? "" : buildLlmTaskSections(task);
  const llmScores =
    !options.pangramPrimary && task.llm
      ? `<div class="scores"><span>AI-generated score ${scoreText(task.llm.ai_generated)}</span></div>`
      : "";
  const pangramScores = options.pangramPrimary && task.pangram
    ? `<div class="scores"><span>Pangram AI score ${offboardingPangramTaskAiScore(task)}</span></div>`
    : "";

  return `<section class="task">
    <div class="task-head">
      <span class="pill ${riskClass(riskFromScore(reportScore))}">${escapeHtml(
        riskFromScore(reportScore),
      )}</span>
      <code>${fleetDashboardTaskLinkHtml(task.id, task.id, escapeHtml)}</code>
      <span>AI score ${reportScore}</span>
      ${
        !options.pangramPrimary && task.pangram
          ? `<span class="muted">Legacy Pangram ${offboardingPangramTaskAiScore(task)}</span>`
          : ""
      }
    </div>
    <table class="meta-table">
      <tr><th>Project</th><td>${escapeHtml(task.project ?? "—")}</td></tr>
      <tr><th>Environment</th><td>${escapeHtml(task.environment ?? "—")}</td></tr>
      ${
        options.showLifecycle
          ? `<tr><th>Lifecycle</th><td>${escapeHtml(formatLifecycleStatus(task.lifecycleStatus))}</td></tr>`
          : ""
      }
      <tr><th>Created</th><td>${escapeHtml(formatDate(task.createdAtIso))}</td></tr>
    </table>
    ${pangramScores}
    ${llmScores}
    <h3>Full prompt</h3>
    <pre class="prompt">${escapeHtml(task.text ?? "")}</pre>
    ${
      options.pangramPrimary
        ? ""
        : `<h3>Deterministic signals</h3>
    ${signalItems ? `<ul>${signalItems}</ul>` : "<p>No deterministic signals flagged.</p>"}`
    }
    ${
      options.pangramPrimary
        ? buildPrimaryPangramSections(task) || "<p>No Pangram analysis available for this task.</p>"
        : `${llmSection || "<p>No LLM review available for this task.</p>"}
    ${buildLegacyPangramSections(task)}`
    }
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
  const showLifecycle = true;
  const isPangramWriter = input.reportVariant === "pangram_writer";
  const pangramPrimary = isPangramWriter;

  const title = isPangramWriter
    ? "Offboarding Pangram authenticity report (task writers)"
    : "Offboarding authenticity report";
  const scopeLine = isPangramWriter
    ? input.pangramWriterMeta?.usedProductionOnly
      ? `<br />Scope: ${input.pangramWriterMeta.maxTasks} most recent production-lifecycle tasks (Pangram v3)`
      : `<br />Scope: ${input.pangramWriterMeta?.maxTasks ?? OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS} most recent tasks (any lifecycle; fewer than ${input.pangramWriterMeta?.maxTasks ?? OFFBOARDING_PANGRAM_WRITER_AUTHENTICITY_MAX_TASKS} production tasks available) · Pangram v3`
    : `<br />Scope: ${OFFBOARDING_AUTHENTICITY_EXTENDED_MAX_TASKS} most recent QA-reviewed tasks (any lifecycle)`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(title)}</title>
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
  .muted { color: #71717a; font-size: 9pt; }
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
  <h1>${escapeHtml(title)}</h1>
  <p class="meta">Generated: ${escapeHtml(generatedText)}${scopeLine}</p>
  ${buildRatingSummaryHtml(input)}
  <h2>Task results</h2>
  ${sortedTasks.map((task) => buildTaskHtml(task, { showLifecycle, pangramPrimary })).join("\n")}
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
