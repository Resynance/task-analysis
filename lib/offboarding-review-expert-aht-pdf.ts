import {
  formatFirstDraftAhtBucketLine,
  overallFirstDraftAhtSeconds,
} from "@/lib/fleet-expert-first-draft-aht";
import {
  formatAvgCreationTimePerTask,
  type OffboardingReviewExpertTaskStatsSnapshot,
} from "@/lib/offboarding-review-shared";

export type OffboardingExpertAhtPdfInput = {
  generatedAtIso: string;
  user: {
    userId: string;
    displayName: string;
    email: string | null;
  };
  stats: OffboardingReviewExpertTaskStatsSnapshot;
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

function formatCount(value: number | null): string {
  return value == null ? "—" : String(value);
}

function formatPercent(value: number | null): string {
  return value == null ? "—" : `${value}%`;
}

export function expertTaskStatsHasReportableAht(
  stats: OffboardingReviewExpertTaskStatsSnapshot,
): boolean {
  if (stats.firstDraftAhtByEnvironment.length > 0) return true;
  if (stats.avgCreationTimeSeconds != null) return true;
  if (stats.acceptanceRate != null) return true;
  if (stats.totalSubmissions != null || stats.tasksCompleted != null) return true;
  return false;
}

export function overallFirstDraftAhtLabel(
  stats: OffboardingReviewExpertTaskStatsSnapshot,
): string {
  const overall =
    overallFirstDraftAhtSeconds(stats.firstDraftAhtByEnvironment) ??
    stats.avgCreationTimeSeconds;
  return formatAvgCreationTimePerTask(overall);
}

export function buildOffboardingExpertAhtReportHtml(
  input: OffboardingExpertAhtPdfInput,
): string {
  const { stats, user } = input;
  const userLine = [
    user.displayName,
    user.email ? ` · ${user.email}` : "",
    ` · ${user.userId}`,
  ].join("");

  const bucketRows = stats.firstDraftAhtByEnvironment
    .map(
      (bucket) => `<tr>
        <td>${escapeHtml(bucket.label)}</td>
        <td class="num">${escapeHtml(formatAvgCreationTimePerTask(bucket.avgCreationTimeSeconds))}</td>
        <td class="num">${bucket.taskCount}</td>
      </tr>`,
    )
    .join("");

  const bucketSection =
    bucketRows.length > 0
      ? `<h2>First-draft AHT by project / environment</h2>
      <p class="muted">Average time on version 1 tasks, grouped by project when available.</p>
      <table>
        <thead>
          <tr><th>Project / environment</th><th>Avg first-draft AHT</th><th>Tasks</th></tr>
        </thead>
        <tbody>${bucketRows}</tbody>
      </table>`
      : `<p class="muted">No first-draft AHT breakdown is cached for this writer.</p>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>First-draft AHT report</title>
<style>
  body { color: #18181b; font-family: Georgia, "Times New Roman", serif; font-size: 11pt; line-height: 1.45; margin: 24pt; }
  h1 { font-size: 18pt; margin: 0 0 8pt; }
  h2 { font-size: 13pt; margin: 18pt 0 8pt; }
  .meta, .muted { color: #52525b; font-size: 9.5pt; }
  .summary { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 6px; margin: 12pt 0; padding: 10pt 12pt; }
  .summary p { margin: 4pt 0; }
  table { border-collapse: collapse; font-size: 9.5pt; margin: 8pt 0 14pt; width: 100%; }
  th, td { border: 1px solid #d4d4d8; padding: 5pt 6pt; text-align: left; vertical-align: top; }
  th { background: #f4f4f5; font-size: 8.5pt; text-transform: uppercase; }
  td.num { text-align: right; white-space: nowrap; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
  }
</style>
</head>
<body>
  <h1>First-draft AHT &amp; Fleet profile</h1>
  <p class="meta">${escapeHtml(userLine)}<br />Generated: ${escapeHtml(formatDate(input.generatedAtIso))}${
    stats.fetchedAtIso
      ? `<br />Fleet profile fetched: ${escapeHtml(formatDate(stats.fetchedAtIso))}`
      : ""
  }</p>
  <section class="summary">
    <p><strong>Overall first-draft AHT:</strong> ${escapeHtml(overallFirstDraftAhtLabel(stats))}</p>
    <p><strong>Total submissions:</strong> ${escapeHtml(formatCount(stats.totalSubmissions))}</p>
    <p><strong>Tasks completed:</strong> ${escapeHtml(formatCount(stats.tasksCompleted))}</p>
    <p><strong>Acceptance rate:</strong> ${escapeHtml(formatPercent(stats.acceptanceRate))}</p>
  </section>
  ${bucketSection}
  ${
    stats.firstDraftAhtByEnvironment.length > 0
      ? `<p class="muted">${stats.firstDraftAhtByEnvironment
          .map((bucket) =>
            escapeHtml(
              formatFirstDraftAhtBucketLine(bucket, formatAvgCreationTimePerTask),
            ),
          )
          .join(" · ")}</p>`
      : ""
  }
  <p class="hint">Use your browser&rsquo;s print dialog and choose <strong>Save as PDF</strong>.</p>
</body>
</html>`;
}
