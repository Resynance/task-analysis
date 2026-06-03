import type { FinanceLhWorkloadReport } from "@/lib/finance-lh-workload-report";

function escapeHtml(value: string): string {
  return value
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

function tableHtml(
  headers: string[],
  rows: string[][],
): string {
  const head = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
  const body = rows
    .map(
      (row) =>
        `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`,
    )
    .join("");
  return `<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>`;
}

export function buildFinanceLhWorkloadReportHtml(
  report: FinanceLhWorkloadReport,
): string {
  const generatedText = formatGeneratedAt(report.generatedAtIso);

  const compareRows = [
    ["Metric", "All created", "Production only"],
    ["Tasks", String(report.created.totalTasks), String(report.production.totalTasks)],
    [
      "Unique authors",
      String(report.created.uniqueAuthors),
      String(report.production.uniqueAuthors),
    ],
    [
      "Top author",
      `${report.created.topAuthorLabel} (${report.created.topAuthorPct}%)`,
      `${report.production.topAuthorLabel} (${report.production.topAuthorPct}%)`,
    ],
    [
      "Top 10 share",
      `${report.created.top10Pct}%`,
      `${report.production.top10Pct}%`,
    ],
    [
      "Median / author",
      String(report.created.medianPerAuthor),
      String(report.production.medianPerAuthor),
    ],
    ["Gini", String(report.created.gini), String(report.production.gini)],
    ["HHI", String(report.created.hhi), String(report.production.hhi)],
    [
      "21+ task authors",
      `${report.created.powerAuthors} (${report.created.powerAuthorVolumePct}% vol)`,
      `${report.production.powerAuthors}`,
    ],
  ];

  const lifecycleRows = report.created.lifecycle.map((row) => [
    row.status,
    String(row.count),
    `${row.pct}%`,
  ]);

  const crosswalkRows = report.topAuthorsCrosswalk.map((row) => [
    row.label,
    String(row.created),
    String(row.production),
    row.productionRatePct == null ? "—" : `${row.productionRatePct}%`,
  ]);

  const createdTierRows = report.created.tiers.map((row) => [
    row.label,
    String(row.tasks),
    `${row.pctOfVolume}%`,
  ]);

  const productionTierRows = report.production.tiers.map((row) => [
    row.label,
    String(row.tasks),
    `${row.pctOfVolume}%`,
  ]);

  const topCreatedRows = report.created.topAuthors
    .slice(0, 10)
    .map((row) => [row.label, String(row.count), `${row.pct}%`]);

  const topProdRows = report.production.topAuthors
    .slice(0, 10)
    .map((row) => [row.label, String(row.count), `${row.pct}%`]);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Finance-lh workload report</title>
<style>
  @page { margin: 0.65in; }
  body { color: #18181b; font-family: "Segoe UI", system-ui, sans-serif; font-size: 10.5pt; line-height: 1.45; margin: 0; }
  h1 { font-size: 20pt; margin: 0 0 6pt; }
  h2 { border-bottom: 1px solid #e4e4e7; font-size: 13pt; margin: 20pt 0 8pt; padding-bottom: 4pt; }
  h3 { font-size: 11pt; margin: 14pt 0 6pt; }
  p { margin: 0 0 8pt; }
  .meta { color: #71717a; font-size: 9pt; }
  .takeaway { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 6px; padding: 10pt; }
  table { border-collapse: collapse; margin: 8pt 0 12pt; width: 100%; }
  th, td { border: 1px solid #e4e4e7; padding: 5pt 7pt; text-align: left; vertical-align: top; }
  th { background: #f4f4f5; font-size: 8.5pt; text-transform: uppercase; letter-spacing: 0.04em; }
  td.num { text-align: right; font-variant-numeric: tabular-nums; }
  .grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12pt; }
  .hint { border: 1px dashed #d4d4d8; border-radius: 6px; color: #71717a; font-size: 9pt; margin-top: 18pt; padding: 8pt; }
  @media print {
    body { print-color-adjust: exact; -webkit-print-color-adjust: exact; }
    .hint { display: none; }
    h2 { page-break-after: avoid; }
    table { page-break-inside: avoid; }
  }
</style>
</head>
<body>
  <h1>Finance long horizon · finance-lh workload</h1>
  <p class="meta">Project: ${escapeHtml(report.projectKey)} · Environment: ${escapeHtml(report.envKey)} · Tasks created on or after ${escapeHtml(report.cutoffDate)} (sourceCreated) · Generated ${generatedText}</p>

  <h2>Executive summary</h2>
  <p class="takeaway">${escapeHtml(report.takeaway)}</p>
  <p class="meta">${report.production.totalTasks} production tasks = ${report.prodPctOfCreated}% of ${report.created.totalTasks} created. ${report.authorsWithProduction} authors have ≥1 production task; ${report.created.authorsWithNoProduction} created-only.</p>

  <h2>Created vs production</h2>
  ${tableHtml(compareRows[0]!, compareRows.slice(1))}

  <h2>Lifecycle mix (all created)</h2>
  ${tableHtml(["Status", "Tasks", "% of created"], lifecycleRows)}

  <h2>Top authors: created → production</h2>
  ${tableHtml(["Author", "Created", "Production", "Conversion"], crosswalkRows)}

  <div class="grid-2">
    <div>
      <h3>Top 10 — created</h3>
      ${tableHtml(["Author", "Tasks", "%"], topCreatedRows)}
    </div>
    <div>
      <h3>Top 10 — production</h3>
      ${tableHtml(["Author", "Tasks", "%"], topProdRows)}
    </div>
  </div>

  <h2>Volume by contributor tier</h2>
  <div class="grid-2">
    <div>
      <h3>All created (${report.created.totalTasks})</h3>
      ${tableHtml(["Tier", "Tasks", "% volume"], createdTierRows)}
    </div>
    <div>
      <h3>Production only (${report.production.totalTasks})</h3>
      ${tableHtml(["Tier", "Tasks", "% volume"], productionTierRows)}
    </div>
  </div>

  <p class="hint">Use your browser print dialog and choose <strong>Save as PDF</strong>.</p>
</body>
</html>`;
}

export function downloadFinanceLhWorkloadPdf(report: FinanceLhWorkloadReport): void {
  const html = buildFinanceLhWorkloadReportHtml(report);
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
