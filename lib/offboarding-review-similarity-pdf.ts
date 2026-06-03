import type { OffboardingReviewSimilaritySnapshot } from "@/lib/offboarding-review-shared";
import { OFFBOARDING_SIMILARITY_MIN_JACCARD_PERCENT } from "@/lib/offboarding-review-shared";
import type {
  PromptSimilarityCheckResult,
  PromptSimilarityPairRow,
} from "@/lib/prompt-similarity-check";
import { isValidAuthorDisplayName } from "@/lib/author-display";

const EXCERPT_CHARS = 140;

export type OffboardingSimilarityPdfInput = {
  generatedAtIso: string;
  displayName: string | null;
  userId: string;
  email: string | null;
  summary: OffboardingReviewSimilaritySnapshot;
  result: PromptSimilarityCheckResult;
  minJaccardPercent: number;
};

export function buildOffboardingSimilarityPdfInput(input: {
  userId: string;
  email?: string | null;
  displayName?: string | null;
  summary: OffboardingReviewSimilaritySnapshot;
  result: PromptSimilarityCheckResult;
  generatedAtIso?: string;
  minJaccardPercent?: number;
}): OffboardingSimilarityPdfInput {
  return {
    generatedAtIso:
      input.generatedAtIso ?? input.summary.checkedAtIso ?? new Date().toISOString(),
    displayName: input.displayName ?? null,
    userId: input.userId,
    email: input.email ?? null,
    summary: input.summary,
    result: input.result,
    minJaccardPercent: input.minJaccardPercent ?? OFFBOARDING_SIMILARITY_MIN_JACCARD_PERCENT,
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

function authorLine(email: string | null, name: string | null): string {
  const parts: string[] = [];
  if (email?.includes("@")) parts.push(escapeHtml(email));
  if (isValidAuthorDisplayName(name) && (!email || name!.toLowerCase() !== email.toLowerCase())) {
    parts.push(escapeHtml(name!.trim()));
  }
  return parts.length > 0 ? parts.join(" · ") : "Unknown author";
}

function excerpt(text: string, max = EXCERPT_CHARS): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return escapeHtml(trimmed);
  return `${escapeHtml(trimmed.slice(0, max).trim())}…`;
}

function buildSummaryHtml(input: OffboardingSimilarityPdfInput): string {
  const { result, summary, minJaccardPercent } = input;
  const cards = [
    { label: "User tasks compared", value: result.targetUserTaskCount },
    { label: "Other authors' tasks", value: result.datasetTaskCount },
    { label: "Comparable user tasks", value: result.comparablePromptCount },
    { label: `Pairs ≥ ${minJaccardPercent}%`, value: summary.pairCount },
    {
      label: "Max overlap",
      value: summary.maxOverlapPercent != null ? `${summary.maxOverlapPercent}%` : "—",
    },
  ];
  return `<div class="summary-grid">${cards
    .map(
      (card) =>
        `<div class="summary-card"><div class="label">${escapeHtml(card.label)}</div><div class="value">${escapeHtml(String(card.value))}</div></div>`,
    )
    .join("")}</div>`;
}

function buildDiagnosticsHtml(result: PromptSimilarityCheckResult): string {
  const d = result.scopeDiagnostics;
  return `<table class="stats">
    <tr>
      <th>Library total</th>
      <th>Production in scope</th>
      <th>Non-production excluded</th>
      <th>Tryouts excluded</th>
    </tr>
    <tr>
      <td>${d.libraryTotal}</td>
      <td>${d.matchProductionCount}</td>
      <td>${d.nonProductionExcludedCount}</td>
      <td>${d.tryoutsExcludedCount}</td>
    </tr>
  </table>`;
}

function pairRowHtml(pair: PromptSimilarityPairRow): string {
  const userTask = escapeHtml(pair.sourceKeyA ?? pair.promptAId);
  const matchedTask = escapeHtml(pair.sourceKeyB ?? pair.promptBId);
  const matchedAuthor = authorLine(pair.authorEmailB, pair.authorNameB);
  return `<tr>
    <td class="pct">${pair.jaccardPercent}%</td>
    <td class="mono">${userTask}</td>
    <td class="mono">${matchedTask}</td>
    <td class="authors">${matchedAuthor}</td>
    <td class="excerpt"><span class="lbl">User</span> ${excerpt(pair.previewA)}<br /><span class="lbl">Match</span> ${excerpt(pair.previewB)}</td>
  </tr>`;
}

function buildPairsHtml(input: OffboardingSimilarityPdfInput): string {
  const { result, minJaccardPercent } = input;
  if (result.pairs.length === 0) {
    const note =
      result.maxOverlapPercent != null
        ? ` Highest overlap in scope was ${result.maxOverlapPercent}%.`
        : "";
    return `<p class="muted">No pairs met the ${minJaccardPercent}% overlap threshold.${escapeHtml(note)}</p>`;
  }

  const cappedNote = result.cappedPairs
    ? '<p class="note">Pair list truncated to top overlaps.</p>'
    : "";

  return `${cappedNote}<table class="pairs">
    <thead>
      <tr>
        <th class="col-pct">Overlap</th>
        <th class="col-task">User task</th>
        <th class="col-task">Matched task</th>
        <th class="authors">Matched author</th>
        <th class="col-excerpt">Prompt excerpts</th>
      </tr>
    </thead>
    <tbody>${result.pairs.map(pairRowHtml).join("")}</tbody>
  </table>`;
}

function buildAuthorSummariesHtml(result: PromptSimilarityCheckResult): string {
  const summaries = result.authorSummaries.filter((row) => row.pairCount > 0);
  if (summaries.length === 0) return "";

  const rows = summaries
    .map(
      (row) => `<tr>
        <td>${escapeHtml(row.authorLabel)}</td>
        <td>${row.promptCount}</td>
        <td>${row.pairCount}</td>
      </tr>`,
    )
    .join("");

  return `<h2>Matched authors</h2>
  <table class="stats">
    <thead>
      <tr>
        <th>Author</th>
        <th>Tasks in dataset</th>
        <th>Overlapping pairs</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

const PRINT_STYLES = `
  * { box-sizing: border-box; }
  @page { size: letter; margin: 0.55in; }
  body {
    font-family: system-ui, -apple-system, "Segoe UI", sans-serif;
    font-size: 9.5pt;
    line-height: 1.4;
    color: #18181b;
    margin: 0;
    padding: 0.45in;
  }
  h1 { font-size: 15pt; margin: 0 0 8pt; font-weight: 700; }
  h2 {
    font-size: 11pt;
    margin: 16pt 0 8pt;
    padding-bottom: 4pt;
    border-bottom: 1px solid #d4d4d8;
    page-break-after: avoid;
  }
  .meta { color: #52525b; font-size: 9pt; margin-bottom: 12pt; }
  .method { color: #71717a; font-size: 8.5pt; margin-bottom: 12pt; }
  .summary-grid {
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    gap: 8pt;
    margin-bottom: 12pt;
  }
  .summary-card {
    border: 1px solid #d4d4d8;
    border-radius: 6pt;
    padding: 8pt;
    background: #fafafa;
  }
  .summary-card .label { color: #71717a; font-size: 8pt; margin-bottom: 4pt; }
  .summary-card .value { font-size: 12pt; font-weight: 700; }
  table {
    width: 100%;
    border-collapse: collapse;
    margin: 0 0 10pt;
    font-size: 8.5pt;
  }
  th, td {
    border: 1px solid #d4d4d8;
    padding: 4pt 5pt;
    text-align: left;
    vertical-align: top;
  }
  th { background: #f4f4f5; font-weight: 600; }
  thead { display: table-header-group; }
  tr { page-break-inside: avoid; break-inside: avoid; }
  table.pairs { table-layout: fixed; }
  table.pairs .col-pct { width: 7%; }
  table.pairs .col-task { width: 18%; }
  table.pairs .authors { width: 20%; font-size: 8pt; }
  table.pairs .col-excerpt { width: auto; }
  table.stats { max-width: 6in; margin-bottom: 8pt; }
  td.pct { white-space: nowrap; font-weight: 600; }
  td.mono {
    font-family: ui-monospace, "SF Mono", Menlo, monospace;
    font-size: 7.5pt;
    word-break: break-all;
  }
  td.excerpt { font-size: 7.5pt; color: #3f3f46; }
  td.excerpt .lbl {
    font-weight: 600;
    color: #71717a;
    margin-right: 2pt;
  }
  .muted, .note { color: #71717a; font-size: 8.5pt; margin: 4pt 0 8pt; }
  .hint {
    border: 1px dashed #d4d4d8;
    border-radius: 6px;
    color: #71717a;
    font-size: 9pt;
    margin-top: 18pt;
    padding: 8pt;
  }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
`;

export function buildOffboardingSimilarityReportHtml(
  input: OffboardingSimilarityPdfInput,
): string {
  const subject =
    input.displayName?.trim() ||
    input.email?.trim() ||
    input.userId;
  const generatedText = formatDate(input.generatedAtIso);
  const checkedText = formatDate(input.summary.checkedAtIso);
  const minPercent = input.minJaccardPercent;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Similarity analysis — ${escapeHtml(subject)}</title>
<style>${PRINT_STYLES}</style>
</head>
<body>
  <h1>Prompt similarity analysis report</h1>
  <p class="meta">${escapeHtml(subject)} · user_id: ${escapeHtml(input.userId)}${input.email ? ` · ${escapeHtml(input.email)}` : ""}</p>
  <p class="meta">Generated: ${escapeHtml(generatedText)} · Check run: ${escapeHtml(checkedText)}</p>
  <p class="method">Compares this user's production-lifecycle prompts against all other authors' production prompts in the local prompt library. Pairs with at least ${minPercent}% Jaccard overlap are listed below (user task vs matched task).</p>
  ${buildSummaryHtml(input)}
  <h2>Scope diagnostics</h2>
  ${buildDiagnosticsHtml(input.result)}
  <h2>Overlapping pairs</h2>
  ${buildPairsHtml(input)}
  ${buildAuthorSummariesHtml(input.result)}
  <p class="hint">Use your browser's print dialog and choose <strong>Save as PDF</strong> to download a PDF file.</p>
</body>
</html>`;
}

export function downloadOffboardingSimilarityPdf(input: OffboardingSimilarityPdfInput): void {
  const html = buildOffboardingSimilarityReportHtml(input);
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
