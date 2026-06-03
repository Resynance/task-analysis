import {
  formatSimilarityScopeLabel,
  getProjectFilterShortLabel,
  type PromptSimilarityProjectReport,
  type PromptSimilarityProjectReportSection,
  type PromptSimilarityPairRow,
} from "@/lib/prompt-similarity-check";
import type { PromptSimilarityScope } from "@/lib/prompt-similarity-check-url";
import { isValidAuthorDisplayName } from "@/lib/author-display";

const EXCERPT_CHARS = 140;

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

function excerpt(text: string, max = EXCERPT_CHARS): string {
  const t = text.trim();
  if (t.length <= max) return escapeHtml(t);
  return `${escapeHtml(t.slice(0, max).trim())}…`;
}

function authorLine(email: string | null, name: string | null): string {
  const parts: string[] = [];
  if (email?.includes("@")) parts.push(escapeHtml(email));
  if (isValidAuthorDisplayName(name) && (!email || name!.toLowerCase() !== email.toLowerCase())) {
    parts.push(escapeHtml(name!.trim()));
  }
  return parts.length > 0 ? parts.join(" · ") : "Unknown author";
}

function pairAuthorsHtml(pair: PromptSimilarityPairRow, scope: PromptSimilarityScope): string {
  if (scope !== "environment") return "";
  if (pair.authorKeyA === pair.authorKeyB) {
    return `<td class="authors">${authorLine(pair.authorEmailA, pair.authorNameA)}</td>`;
  }
  return `<td class="authors">A: ${authorLine(pair.authorEmailA, pair.authorNameA)}<br />B: ${authorLine(pair.authorEmailB, pair.authorNameB)}</td>`;
}

function sectionStatsTable(section: PromptSimilarityProjectReportSection): string {
  const r = section.result;
  return `<table class="stats">
    <tr>
      <th>Production</th>
      <th>Compared</th>
      <th>Comparable</th>
      <th>Pairs ≥ ${r.minJaccardPercent}%</th>
    </tr>
    <tr>
      <td>${r.scopeDiagnostics.matchProductionCount}</td>
      <td>${r.promptCount}</td>
      <td>${r.comparablePromptCount}</td>
      <td>${r.pairCount}</td>
    </tr>
  </table>`;
}

function pairsTableHtml(
  section: PromptSimilarityProjectReportSection,
  scope: PromptSimilarityScope,
): string {
  const { result } = section;
  if (result.pairs.length === 0) {
    const note =
      result.maxOverlapPercent != null
        ? ` Highest overlap in scope was ${result.maxOverlapPercent}%.`
        : "";
    return `<p class="muted">No pairs met the overlap threshold.${escapeHtml(note)}</p>`;
  }

  const authorCol = scope === "environment" ? "<th>Authors</th>" : "";

  const rows = result.pairs
    .map((pair) => {
      const taskA = escapeHtml(pair.sourceKeyA ?? pair.promptAId);
      const taskB = escapeHtml(pair.sourceKeyB ?? pair.promptBId);
      return `<tr>
        <td class="pct">${pair.jaccardPercent}%</td>
        <td class="mono">${taskA}</td>
        <td class="mono">${taskB}</td>
        ${pairAuthorsHtml(pair, scope)}
        <td class="excerpt"><span class="lbl">A</span> ${excerpt(pair.previewA)}<br /><span class="lbl">B</span> ${excerpt(pair.previewB)}</td>
      </tr>`;
    })
    .join("");

  return `<table class="pairs">
    <thead>
      <tr>
        <th class="col-pct">Overlap</th>
        <th class="col-task">Task A</th>
        <th class="col-task">Task B</th>
        ${authorCol}
        <th class="col-excerpt">Prompt excerpts</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
}

function sectionHtml(
  section: PromptSimilarityProjectReportSection,
  scope: PromptSimilarityScope,
  index: number,
): string {
  const extra =
    section.result.cappedPairs
      ? '<p class="note">Pair list truncated to top overlaps.</p>'
      : "";
  return `<section class="env-section${index > 0 ? " env-section-break" : ""}">
  <h2>${escapeHtml(section.envLabel)}</h2>
  ${sectionStatsTable(section)}
  ${extra}
  ${pairsTableHtml(section, scope)}
</section>`;
}

function projectOverviewHtml(report: PromptSimilarityProjectReport): string {
  const rows = report.sections
    .map((section) => {
      const r = section.result;
      const max =
        r.maxOverlapPercent != null ? `${r.maxOverlapPercent}%` : "—";
      return `<tr>
        <td>${escapeHtml(section.envLabel)}</td>
        <td>${r.scopeDiagnostics.matchProductionCount}</td>
        <td>${r.promptCount}</td>
        <td>${r.pairCount}</td>
        <td>${max}</td>
      </tr>`;
    })
    .join("");

  return `<table class="overview">
    <thead>
      <tr>
        <th>Environment</th>
        <th>Production</th>
        <th>Compared</th>
        <th>Pairs ≥ ${report.minJaccardPercent}%</th>
        <th>Max overlap</th>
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
    margin: 0 0 8pt;
    padding-bottom: 4pt;
    border-bottom: 1px solid #d4d4d8;
    page-break-after: avoid;
  }
  .meta { color: #52525b; font-size: 9pt; margin-bottom: 12pt; }
  .meta p { margin: 2pt 0; }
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
  table.pairs .col-task { width: 19%; }
  table.pairs .authors { width: 22%; font-size: 8pt; }
  table.pairs .col-excerpt { width: auto; }
  table.stats { max-width: 4.5in; margin-bottom: 8pt; }
  table.stats th { width: 25%; }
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
  .env-section { margin-bottom: 16pt; }
  .env-section-break { page-break-before: always; break-before: page; }
  .muted, .note { color: #71717a; font-size: 8.5pt; margin: 4pt 0 8pt; }
  .hint {
    font-size: 8.5pt;
    color: #71717a;
    margin-top: 14pt;
    padding: 8pt;
    border: 1px dashed #d4d4d8;
    border-radius: 4px;
    page-break-inside: avoid;
  }
  @media print {
    body { padding: 0; print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
`;

/** Self-contained HTML for printing or “Save as PDF” from the browser. */
export function buildPromptSimilarityProjectReportHtml(
  report: PromptSimilarityProjectReport,
  docTitle: string,
): string {
  const scopeLabel = formatSimilarityScopeLabel(report.scope);
  const tryoutsNote = report.includeTryouts
    ? "Tryouts onboarding imports included."
    : "Tryouts onboarding imports excluded.";

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${escapeHtml(docTitle)}</title>
<style>${PRINT_STYLES}</style>
</head>
<body>
  <h1>Prompt similarity — ${escapeHtml(report.projectLabel)}</h1>
  <div class="meta">
    <p>Generated: ${formatGeneratedAt(report.generatedAtIso)}</p>
    <p>Comparison mode: ${escapeHtml(scopeLabel)} · Minimum overlap: ${report.minJaccardPercent}%</p>
    <p>${escapeHtml(tryoutsNote)} · Production lifecycle only</p>
  </div>
  <h2>Overview by environment</h2>
  ${projectOverviewHtml(report)}
  ${report.sections.map((s, i) => sectionHtml(s, report.scope, i)).join("\n")}
  <p class="hint">In the print dialog, turn off <strong>Headers and footers</strong> to hide the browser URL and page chrome. Choose <strong>Save as PDF</strong> to download.</p>
</body>
</html>`;
}

/** Opens a printable HTML report in a new tab (client-only). */
export function downloadPromptSimilarityProjectPdf(
  report: PromptSimilarityProjectReport,
  filenameBase?: string,
): void {
  const slug =
    typeof report.projectFilter === "string"
      ? report.projectFilter
      : report.projectLabel.replace(/\s+/g, "-").toLowerCase();
  const docTitle =
    filenameBase?.replace(/\.pdf$/i, "") ??
    `similarity-${slug}-${report.generatedAtIso.slice(0, 10)}`;
  const html = buildPromptSimilarityProjectReportHtml(report, docTitle);

  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const w = window.open(url, "_blank", "noopener,noreferrer");
  if (!w) {
    URL.revokeObjectURL(url);
    throw new Error(
      "Could not open print window (popup blocked). Allow popups for this site and try again.",
    );
  }

  const cleanup = () => {
    try {
      URL.revokeObjectURL(url);
    } catch {
      /* ignore */
    }
  };

  let printed = false;
  const triggerPrint = () => {
    if (printed) return;
    printed = true;
    try {
      w.focus();
      w.print();
    } finally {
      setTimeout(cleanup, 60_000);
    }
  };

  w.addEventListener("load", () => setTimeout(triggerPrint, 200), { once: true });
  setTimeout(triggerPrint, 1200);
}
