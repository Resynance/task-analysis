import {
  newUsersReportProjectLabel,
  type NewUsersReport,
  type NewUsersScoreBreakdown,
} from "@/lib/new-users-report-types";
import type { NewUsersTaskQualityReport } from "@/lib/new-users-themes";

export type NewUsersReportPdfInput = {
  report: NewUsersReport;
  analysis: NewUsersTaskQualityReport;
  guidelineNames?: string[];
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

function formatRubricMix(scores: NewUsersScoreBreakdown): string {
  const parts: string[] = [];
  if (scores.excellent > 0) parts.push(`E ${scores.excellent}`);
  if (scores.average > 0) parts.push(`A ${scores.average}`);
  if (scores.poor > 0) parts.push(`P ${scores.poor}`);
  if (scores.pruned > 0) parts.push(`X ${scores.pruned}`);
  if (scores.pending > 0) parts.push(`Unscored ${scores.pending}`);
  return parts.length > 0 ? parts.join(" · ") : "—";
}

function formatProductionCell(
  tasksProduction: number,
  scoresProduction: NewUsersScoreBreakdown,
): string {
  if (tasksProduction <= 0) return "—";
  const mix = formatRubricMix(scoresProduction);
  return mix === "—" ? String(tasksProduction) : `${tasksProduction} · ${mix}`;
}

function formatNonProduction(
  tasksNonProduction: number,
  lifecycleCounts: Array<{ key: string; count: number }>,
): string {
  if (tasksNonProduction <= 0) return "—";
  const nonProd = lifecycleCounts.filter(
    (row) => row.key.trim().toLowerCase() !== "production",
  );
  if (nonProd.length === 0) return String(tasksNonProduction);
  const detail = nonProd.map((row) => `${row.key} ${row.count}`).join(", ");
  return `${tasksNonProduction} (${detail})`;
}

function coachingSectionHtml(analysis: NewUsersTaskQualityReport): string {
  const strengths = analysis.strengths
    .map(
      (item, idx) => `
        <section class="coaching-item strength">
          <h3>${idx + 1}. ${escapeHtml(item.title)}</h3>
          <p>${escapeHtml(item.body)}</p>
        </section>`,
    )
    .join("");

  const improvements = analysis.improvements
    .map(
      (item, idx) => `
        <section class="coaching-item improvement">
          <h3>${idx + 1}. ${escapeHtml(item.title)}</h3>
          <p>${escapeHtml(item.body)}</p>
        </section>`,
    )
    .join("");

  return `
    <h2>Task quality coaching</h2>
    <p class="overview">${escapeHtml(analysis.overview)}</p>
    <h3 class="subsection">What strong tasks do well</h3>
    ${strengths || "<p class=\"muted\">—</p>"}
    <h3 class="subsection">How weaker tasks can improve</h3>
    ${improvements || "<p class=\"muted\">—</p>"}
  `;
}

function writersTableHtml(report: NewUsersReport): string {
  if (report.users.length === 0) {
    return "<p class=\"muted\">No writers in cohort.</p>";
  }

  const rows = report.users
    .map((user) => {
      const joined =
        user.dateJoinedLabel != null
          ? escapeHtml(user.dateJoinedLabel) +
            (user.daysSinceJoin != null
              ? `<br /><span class="sub">${user.daysSinceJoin}d ago</span>`
              : "")
          : "—";
      const poorPct =
        user.scores.poorPercent != null ? `${user.scores.poorPercent}%` : "—";

      return `<tr>
        <td class="writer">
          <strong>${escapeHtml(user.displayName)}</strong><br />
          <span class="sub">${escapeHtml(user.email)}</span>
        </td>
        <td>${joined}</td>
        <td class="num">${user.tasksAllStatuses}</td>
        <td class="num prod">${escapeHtml(formatProductionCell(user.tasksProduction, user.scoresProduction))}</td>
        <td class="num">${escapeHtml(formatNonProduction(user.tasksNonProduction, user.lifecycleCounts))}</td>
        <td class="mix">${escapeHtml(formatRubricMix(user.scores))}</td>
        <td class="num poor">${escapeHtml(poorPct)}</td>
      </tr>`;
    })
    .join("");

  return `<table class="writers">
    <thead>
      <tr>
        <th>Writer</th>
        <th>Joined</th>
        <th>Tasks</th>
        <th>Prod.</th>
        <th>Non-prod</th>
        <th>Rubric (all)</th>
        <th>POOR %</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  </table>`;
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
  h2.writers-section { page-break-before: always; break-before: page; }
  h3.subsection {
    font-size: 10pt;
    text-transform: uppercase;
    letter-spacing: 0.06em;
    color: #6b7280;
    margin: 18px 0 8px;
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
  .overview { font-size: 10.5pt; margin: 0 0 16px; white-space: pre-wrap; }
  .coaching-item {
    border: 1px solid #e5e7eb;
    border-radius: 6px;
    padding: 10px 12px;
    margin-bottom: 10px;
    page-break-inside: avoid;
  }
  .coaching-item h3 { margin: 0 0 6px; font-size: 11pt; }
  .coaching-item p { margin: 0; font-size: 10pt; color: #374151; }
  .coaching-item.strength { border-left: 3px solid #059669; }
  .coaching-item.improvement { border-left: 3px solid #d97706; }
  table.writers {
    width: 100%;
    border-collapse: collapse;
    font-size: 9pt;
    margin-top: 8px;
  }
  table.writers th,
  table.writers td {
    border: 1px solid #e5e7eb;
    padding: 6px 8px;
    vertical-align: top;
    text-align: left;
  }
  table.writers th {
    background: #f3f4f6;
    font-size: 8pt;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    color: #4b5563;
  }
  td.writer strong { font-size: 9.5pt; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  td.mix { font-size: 8.5pt; }
  td.poor { color: #b91c1c; }
  .sub { font-size: 8pt; color: #6b7280; }
  .muted { color: #6b7280; font-size: 9pt; }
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
  }
`;

export function buildNewUsersReportPdfHtml(input: NewUsersReportPdfInput): string {
  const { report, analysis } = input;
  const generatedAtIso = input.generatedAtIso ?? new Date().toISOString();
  const guidelineLine =
    input.guidelineNames && input.guidelineNames.length > 0
      ? `Guidelines referenced in coaching: ${input.guidelineNames.map(escapeHtml).join(", ")}.`
      : "";

  const cohortSourceLine =
    report.cohortSource === "fleet-export"
      ? `Cohort from ${escapeHtml(report.fleetExportRelativePath)} (${report.cohortUserCount} writers joined in last ${report.maxJoinDays} days). @fleet.so excluded.`
      : `Cohort from onboard list (${report.cohortUserCount} writers).`;

  const projectLine =
    report.projectFilter === "all"
      ? ""
      : `<p>Project scope: ${escapeHtml(newUsersReportProjectLabel(report.projectFilter))} (task counts and coaching samples only).</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>New writer onboarding report — ${formatGeneratedAt(generatedAtIso)}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  <h1>New writer onboarding report</h1>
  <div class="meta">
    <p>Generated: ${formatGeneratedAt(generatedAtIso)}</p>
    <p>${cohortSourceLine}</p>
    ${projectLine}
    ${guidelineLine ? `<p>${guidelineLine}</p>` : ""}
  </div>
  <div class="summary">
    <strong>Cohort summary:</strong>
    ${report.cohortUserCount} writers ·
    ${report.aggregate.total} tasks (all statuses) ·
    ${report.aggregate.poor} POOR scored ·
    POOR rate ${report.aggregate.poorPercent != null ? `${report.aggregate.poorPercent}%` : "—"}
    (classified tasks only)
  </div>

  ${coachingSectionHtml(analysis)}

  <h2 class="writers-section">Writers (${report.users.length})</h2>
  <p class="muted">Sorted by last name. Production column rubric mix matches home / with Task status = production. Rubric (all) includes every lifecycle.</p>
  ${writersTableHtml(report)}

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
export function openNewUsersReportPdf(
  input: NewUsersReportPdfInput,
): void {
  const html = buildNewUsersReportPdfHtml(input);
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
