import { promptQualityRatingLabel } from "@/lib/feedback-prompt-quality-rating";
import { formatPassAtKPercent } from "@/lib/pass-at-k-from-extra";
import {
  TOP_PROMPTS_MAX_ENTRIES,
  type TopPromptsReport,
} from "@/lib/top-prompts-report-types";

export type TopPromptsReportPdfInput = {
  report: TopPromptsReport;
  generatedAtIso?: string;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatGeneratedAt(iso: string): string {
  const gen = new Date(iso);
  if (Number.isNaN(gen.getTime())) return escapeHtml(iso);
  return escapeHtml(
    gen.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
  );
}

function entryBlockHtml(
  entry: TopPromptsReport["entries"][number],
): string {
  const reasoning = entry.aiRationale
    ? `<h4>Why this prompt scores well</h4><p class="reasoning">${escapeHtml(entry.aiRationale)}</p>`
    : "";

  const feedback = entry.feedbackBody
    ? `<h4>QA feedback</h4><pre class="feedback">${escapeHtml(entry.feedbackBody)}</pre>`
    : "";

  const rubricBadge = entry.aiScore
    ? `<span class="badge excellent">${escapeHtml(entry.aiScore)}</span>`
    : `<span class="badge">Unscored</span>`;
  const qaBadge = entry.qaRating
    ? `<span class="badge top10">${escapeHtml(promptQualityRatingLabel(entry.qaRating))}</span>`
    : "";

  return `
    <article class="entry">
      <header class="entry-head">
        <div class="entry-rank">
          <span class="rank-label">#${entry.rank}</span>
          ${entry.taskKey ? `<span class="task-key">${escapeHtml(entry.taskKey)}</span>` : ""}
        </div>
        <div class="badges">
          ${rubricBadge}
          ${qaBadge}
        </div>
      </header>
      <table class="meta-grid">
        <tr>
          <th>Task writer</th>
          <td>${escapeHtml(entry.writerLabel)}</td>
          <th>QA reviewer</th>
          <td>${escapeHtml(entry.reviewerLabel ?? "—")}</td>
        </tr>
        <tr>
          <th>Pass@k</th>
          <td colspan="3">${escapeHtml(formatPassAtKPercent(entry.passAtKScore))} <span class="meta-hint">(lower is better)</span></td>
        </tr>
      </table>
      <h4>Prompt</h4>
      <pre class="prompt">${escapeHtml(entry.promptBody)}</pre>
      ${reasoning}
      ${feedback}
    </article>`;
}

const PRINT_STYLES = `
  body {
    font-family: Arial, Helvetica, sans-serif;
    margin: 24px;
    color: #111827;
    line-height: 1.45;
    font-size: 11pt;
  }
  h1 { margin: 0 0 6px; font-size: 20pt; }
  h2 {
    font-size: 13pt;
    margin: 28px 0 10px;
    padding-bottom: 4px;
    border-bottom: 1px solid #e5e7eb;
    page-break-after: avoid;
  }
  h4 {
    font-size: 9pt;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #6b7280;
    margin: 16px 0 6px;
  }
  .meta { color: #4b5563; font-size: 9pt; margin-bottom: 16px; }
  .meta p { margin: 2px 0; }
  .summary {
    font-size: 9.5pt;
    color: #374151;
    margin: 0 0 20px;
    padding: 10px 12px;
    background: #f9fafb;
    border: 1px solid #e5e7eb;
    border-radius: 6px;
  }
  article.entry {
    border: 1px solid #e5e7eb;
    border-radius: 8px;
    padding: 14px 16px;
    margin-bottom: 18px;
    page-break-inside: avoid;
  }
  .entry-head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    border-bottom: 1px solid #e5e7eb;
    padding-bottom: 10px;
    margin-bottom: 10px;
  }
  .rank-label { font-weight: 700; font-size: 12pt; }
  .task-key {
    display: block;
    font-family: ui-monospace, monospace;
    font-size: 8.5pt;
    color: #6b7280;
    margin-top: 4px;
    word-break: break-all;
  }
  .badges { display: flex; gap: 6px; flex-shrink: 0; }
  .badge {
    font-size: 8pt;
    font-weight: 600;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 3px 8px;
    border-radius: 999px;
    border: 1px solid #d1d5db;
  }
  .badge.excellent {
    color: #047857;
    background: #ecfdf5;
    border-color: #a7f3d0;
  }
  .badge.top10 {
    color: #047857;
    background: #ecfdf5;
    border-color: #a7f3d0;
  }
  table.meta-grid {
    width: 100%;
    border-collapse: collapse;
    font-size: 9.5pt;
    margin-bottom: 4px;
  }
  table.meta-grid th,
  table.meta-grid td {
    border: 1px solid #e5e7eb;
    padding: 6px 8px;
    vertical-align: top;
    text-align: left;
  }
  table.meta-grid th {
    width: 14%;
    background: #f9fafb;
    font-size: 8pt;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #6b7280;
  }
  pre.prompt {
    white-space: pre-wrap;
    word-break: break-word;
    font-family: ui-monospace, monospace;
    font-size: 9pt;
    line-height: 1.4;
    background: #f9fafb;
    border: 1px solid #e5e7eb;
    border-radius: 6px;
    padding: 10px 12px;
    margin: 0;
    max-height: none;
  }
  p.reasoning {
    font-size: 10.5pt;
    color: #374151;
    margin: 0;
    white-space: pre-wrap;
  }
  pre.feedback {
    white-space: pre-wrap;
    word-break: break-word;
    font-family: ui-monospace, monospace;
    font-size: 9.5pt;
    line-height: 1.4;
    color: #374151;
    background: #f9fafb;
    border: 1px solid #e5e7eb;
    border-radius: 6px;
    padding: 10px 12px;
    margin: 0;
  }
  .sub { font-size: 8pt; color: #6b7280; }
  .muted { color: #6b7280; font-size: 9.5pt; }
  .hint {
    margin-top: 20px;
    padding: 8px 10px;
    font-size: 8.5pt;
    color: #6b7280;
    border: 1px dashed #d1d5db;
    border-radius: 4px;
  }
  @page { size: A4; margin: 14mm; }
  @media print {
    body { margin: 0; }
    .hint { display: none; }
    article.entry { page-break-inside: avoid; }
  }
`;

export function buildTopPromptsReportPdfHtml(input: TopPromptsReportPdfInput): string {
  const { report } = input;
  const generatedAtIso = input.generatedAtIso ?? new Date().toISOString();
  const { diagnostics } = report;

  const entriesHtml =
    report.entries.length > 0
      ? report.entries.map(entryBlockHtml).join("")
      : `<p class="muted">No entries in this export.</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Top prompts — ${escapeHtml(report.projectLabel)} · ${escapeHtml(report.envLabel)}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  <h1>Top prompts report</h1>
  <div class="meta">
    <p>Generated: ${formatGeneratedAt(generatedAtIso)}</p>
    <p>Scope: ${escapeHtml(report.projectLabel)} · ${escapeHtml(report.envLabel)}</p>
    <p>Criteria: production lifecycle, Excellent AI score, QA ${escapeHtml(promptQualityRatingLabel("top_10"))} on linked feedback (matched via task key).</p>
  </div>
  <div class="summary">
    <strong>Scope diagnostics:</strong>
    ${diagnostics.productionExcellentCount} production + Excellent ·
    ${diagnostics.top10FeedbackInScopeCount} QA Top 10% tasks in environment ·
    ${diagnostics.matchedCount} matched ·
    showing up to ${TOP_PROMPTS_MAX_ENTRIES} (${report.entries.length} in this PDF)
  </div>

  <h2>Top prompts (${report.entries.length})</h2>
  ${entriesHtml}

  <p class="hint">In the print dialog, turn off <strong>Headers and footers</strong> for a cleaner PDF. Choose <strong>Save as PDF</strong> to download.</p>
  <script>
    window.addEventListener("load", () => {
      window.focus();
      window.print();
    });
  </script>
</body>
</html>`;
}

/** Opens a print-ready HTML report in a new tab (client-only). */
export function openTopPromptsReportPdf(input: TopPromptsReportPdfInput): void {
  const html = buildTopPromptsReportPdfHtml(input);
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const win = window.open(url, "_blank", "noopener,noreferrer");
  if (!win) {
    URL.revokeObjectURL(url);
    throw new Error(
      "Pop-up blocked. Allow pop-ups for this site, then try Export PDF again.",
    );
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
