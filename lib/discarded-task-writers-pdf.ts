import {
  DISCARDED_TASK_HIGH_REVISION_THRESHOLD,
  normalizeDiscardedTaskWritersReport,
  type DiscardedTaskSample,
  type DiscardedTaskWritersReport,
} from "@/lib/discarded-task-writers-types";

export type DiscardedTaskWritersPdfInput = {
  report: DiscardedTaskWritersReport;
  generatedAtIso?: string;
};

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

function formatWindowRange(startIso: string, endIso: string): string {
  const fmt = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  };
  return `${fmt(startIso)} – ${fmt(endIso)}`;
}

function formatTaskCreated(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function taskRowsHtml(tasks: DiscardedTaskSample[]): string {
  return tasks
    .map((task) => {
      const revisionCell =
        task.revisionCount != null
          ? task.highRevision
            ? `${task.revisionCount} (>2)`
            : String(task.revisionCount)
          : "—";
      const rowClass = task.highRevision ? ' class="high-revision"' : "";
      return `
        <tr${rowClass}>
          <td class="mono">${escapeHtml(task.sourceKey ?? task.promptId)}</td>
          <td>${escapeHtml(task.lifecycleLabel)}</td>
          <td>${escapeHtml(task.envLabel)}</td>
          <td class="num">${escapeHtml(revisionCell)}</td>
          <td>${escapeHtml(formatTaskCreated(task.createdAtIso))}</td>
        </tr>`;
    })
    .join("");
}

function writerBlockHtml(writer: {
  displayName: string;
  email: string | null;
  countLabel: string;
  tasks: DiscardedTaskSample[];
}): string {
  const contact = writer.email
    ? `<p class="writer-email">${escapeHtml(writer.email)}</p>`
    : "";

  return `
    <article class="writer">
      <header class="writer-head">
        <div>
          <h3 class="writer-name">${escapeHtml(writer.displayName)}</h3>
          ${contact}
        </div>
        <p class="writer-count">${escapeHtml(writer.countLabel)}</p>
      </header>
      <table>
        <thead>
          <tr>
            <th>Task</th>
            <th>Status</th>
            <th>Environment</th>
            <th>Revisions</th>
            <th>Created</th>
          </tr>
        </thead>
        <tbody>${taskRowsHtml(writer.tasks)}</tbody>
      </table>
    </article>`;
}

function categorySectionHtml(props: {
  title: string;
  description: string;
  emptyMessage: string;
  writers: Array<{
    displayName: string;
    email: string | null;
    countLabel: string;
    tasks: DiscardedTaskSample[];
  }>;
}): string {
  const writersHtml =
    props.writers.length > 0
      ? props.writers.map(writerBlockHtml).join("")
      : `<p class="muted">${escapeHtml(props.emptyMessage)}</p>`;

  return `
    <section class="category">
      <h2 class="category-title">${escapeHtml(props.title)}</h2>
      <p class="muted">${escapeHtml(props.description)}</p>
      ${writersHtml}
    </section>`;
}

const PRINT_STYLES = `
  @page { size: A4; margin: 14mm; }
  body {
    color: #18181b;
    font-family: "Segoe UI", system-ui, sans-serif;
    font-size: 10.5pt;
    line-height: 1.45;
    margin: 24px;
  }
  h1 { font-size: 20pt; margin: 0 0 6pt; }
  h2.category-title {
    font-size: 14pt;
    margin: 0 0 6pt;
    page-break-after: avoid;
  }
  h3.writer-name {
    font-size: 13pt;
    margin: 0;
    page-break-after: avoid;
  }
  p { margin: 0 0 8pt; }
  .meta { color: #71717a; font-size: 9pt; }
  .summary {
    background: #fafafa;
    border: 1px solid #e4e4e7;
    border-radius: 6px;
    display: grid;
    gap: 8pt;
    grid-template-columns: repeat(5, 1fr);
    margin: 14pt 0 18pt;
    padding: 10pt 12pt;
  }
  .summary dt {
    color: #71717a;
    font-size: 8pt;
    letter-spacing: 0.05em;
    margin: 0 0 2pt;
    text-transform: uppercase;
  }
  .summary dd {
    font-variant-numeric: tabular-nums;
    margin: 0;
  }
  section.category {
    margin-bottom: 20pt;
    page-break-inside: avoid;
  }
  article.writer {
    border: 1px solid #e4e4e7;
    border-radius: 8px;
    margin-bottom: 16pt;
    page-break-inside: avoid;
    padding: 12pt 14pt;
  }
  .writer-head {
    align-items: baseline;
    display: flex;
    gap: 12pt;
    justify-content: space-between;
    margin-bottom: 8pt;
  }
  .writer-email { color: #71717a; font-size: 9pt; margin: 2pt 0 0; }
  .writer-count {
    color: #be123c;
    font-size: 10pt;
    font-variant-numeric: tabular-nums;
    font-weight: 600;
    margin: 0;
    white-space: nowrap;
  }
  table {
    border-collapse: collapse;
    margin: 0;
    width: 100%;
  }
  th, td {
    border: 1px solid #e4e4e7;
    padding: 5pt 7pt;
    text-align: left;
    vertical-align: top;
  }
  th {
    background: #f4f4f5;
    font-size: 8.5pt;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }
  td.mono {
    font-family: ui-monospace, monospace;
    font-size: 9pt;
    word-break: break-all;
  }
  td.num { font-variant-numeric: tabular-nums; }
  tr.high-revision td { background: #fffbeb; }
  tr.high-revision td.num { color: #b45309; font-weight: 600; }
  .muted { color: #71717a; font-size: 9.5pt; }
  .hint {
    border: 1px dashed #d4d4d8;
    border-radius: 6px;
    color: #71717a;
    font-size: 9pt;
    margin-top: 18pt;
    padding: 8pt;
  }
  @media print {
    body { margin: 0; }
    .hint { display: none; }
    article.writer { page-break-inside: avoid; }
  }
`;

export function buildDiscardedTaskWritersPdfHtml(
  input: DiscardedTaskWritersPdfInput,
): string {
  const report = normalizeDiscardedTaskWritersReport(input.report);
  const generatedAtIso = input.generatedAtIso ?? report.generatedAtIso;
  const windowLabel = formatWindowRange(report.windowStartIso, report.windowEndIso);

  const aliasNote =
    report.projectFilter === "long-horizon" ||
    report.projectFilter === "finance_long_horizon"
      ? " Includes long-horizon and finance_long_horizon imports."
      : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Discarded task writers — ${escapeHtml(report.projectLabel)}</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  <h1>Discarded task writers</h1>
  <p class="meta">
    Generated ${formatGeneratedAt(generatedAtIso)} ·
    Project: ${escapeHtml(report.projectLabel)} ·
    Window: ${escapeHtml(windowLabel)} (${report.windowDays} days)
  </p>
  <p class="meta">
    Two writer lists for tasks created in the window, in any environment.${escapeHtml(aliasNote)}
    Category 1: at least ${report.minDiscardedCount} discarded tasks.
    Category 2: at least one task with more than ${DISCARDED_TASK_HIGH_REVISION_THRESHOLD} revisions in any lifecycle status.
  </p>

  <dl class="summary">
    <div>
      <dt>Discarded tasks (window)</dt>
      <dd>${report.totalDiscardedTasksInWindow.toLocaleString()}</dd>
    </div>
    <div>
      <dt>Writers (≥${report.minDiscardedCount} discarded)</dt>
      <dd>${report.discardedWritersMatchingThreshold.toLocaleString()}</dd>
    </div>
    <div>
      <dt>High-revision tasks (window)</dt>
      <dd>${report.totalHighRevisionTasksInWindow.toLocaleString()}</dd>
    </div>
    <div>
      <dt>Writers (&gt;${DISCARDED_TASK_HIGH_REVISION_THRESHOLD} revisions)</dt>
      <dd>${report.highRevisionWritersCount.toLocaleString()}</dd>
    </div>
    <div>
      <dt>Window</dt>
      <dd>${escapeHtml(windowLabel)}</dd>
    </div>
  </dl>

  ${categorySectionHtml({
    title: "Multiple discarded tasks",
    description: `Writers with at least ${report.minDiscardedCount} tasks in discarded lifecycle during the window.`,
    emptyMessage: "No writers matched the discarded-task threshold for this project and window.",
    writers: report.discardedWriters.map((writer) => ({
      displayName: writer.displayName,
      email: writer.email,
      countLabel: `${writer.discardedCount} discarded`,
      tasks: writer.tasks,
    })),
  })}

  ${categorySectionHtml({
    title: "High-revision tasks",
    description: `Writers with at least one task with more than ${DISCARDED_TASK_HIGH_REVISION_THRESHOLD} revisions in any lifecycle status during the window.`,
    emptyMessage: "No writers had high-revision tasks in this project and window.",
    writers: report.highRevisionWriters.map((writer) => ({
      displayName: writer.displayName,
      email: writer.email,
      countLabel: `${writer.highRevisionCount} high revision${writer.highRevisionCount === 1 ? "" : "s"}`,
      tasks: writer.tasks,
    })),
  })}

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
export function openDiscardedTaskWritersPdf(input: DiscardedTaskWritersPdfInput): void {
  const html = buildDiscardedTaskWritersPdfHtml(input);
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
