import {
  OFFBOARDING_SLACK_FLAG_REPORT_CATEGORY_LABELS,
  OFFBOARDING_SLACK_FLAG_REPORT_CATEGORY_ORDER,
  type OffboardingSlackFlagReport,
  type OffboardingSlackFlagReportEntry,
} from "@/lib/offboarding-review-slack-flag-report-types";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatIso(iso: string | null): string {
  if (!iso?.trim()) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return escapeHtml(iso);
  return escapeHtml(
    d.toLocaleString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit",
    }),
  );
}

function renderEntry(entry: OffboardingSlackFlagReportEntry): string {
  const link = entry.thread
    ? `<a href="${escapeHtml(entry.thread.threadUrl)}">Open thread</a>`
    : "—";
  const flags = entry.flagSummaryText
    ? escapeHtml(entry.flagSummaryText)
    : "—";
  const notes = entry.notes
    ? `<div class="notes">${escapeHtml(entry.notes)}</div>`
    : "";
  return `<tr>
    <td>${escapeHtml(entry.displayName)}</td>
    <td>${entry.email ? escapeHtml(entry.email) : "—"}</td>
    <td>${formatIso(entry.threadCreatedAtIso)}</td>
    <td>${flags}</td>
    <td>${link}${notes}</td>
  </tr>`;
}

function renderSection(
  title: string,
  entries: OffboardingSlackFlagReportEntry[],
): string {
  if (entries.length === 0) {
    return `<section class="category">
      <h2>${escapeHtml(title)} <span class="count">(0)</span></h2>
      <p class="empty">None</p>
    </section>`;
  }
  const rows = entries.map(renderEntry).join("");
  return `<section class="category">
    <h2>${escapeHtml(title)} <span class="count">(${entries.length})</span></h2>
    <table>
      <thead>
        <tr>
          <th>Name</th>
          <th>Email</th>
          <th>Thread created</th>
          <th>Reaction flags</th>
          <th>Slack</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  </section>`;
}

export function buildOffboardingSlackFlagReportHtml(
  report: OffboardingSlackFlagReport,
): string {
  const sections = OFFBOARDING_SLACK_FLAG_REPORT_CATEGORY_ORDER.map((category) =>
    renderSection(
      OFFBOARDING_SLACK_FLAG_REPORT_CATEGORY_LABELS[category],
      report.categories[category],
    ),
  ).join("");

  const archiveNote = report.refreshedArchive
    ? "Archive refreshed from Slack before this run."
    : "Used existing local slackdump archive.";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Offboarding Slack flag report</title>
  <style>
    :root { color-scheme: light; }
    body {
      font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, sans-serif;
      line-height: 1.45;
      color: #18181b;
      max-width: 960px;
      margin: 2rem auto;
      padding: 0 1.25rem 3rem;
    }
    h1 { font-size: 1.5rem; margin-bottom: 0.25rem; }
    .meta { color: #52525b; font-size: 0.92rem; margin-bottom: 1.5rem; }
    .legend { background: #fafafa; border: 1px solid #e4e4e7; border-radius: 8px; padding: 0.75rem 1rem; margin-bottom: 1.5rem; font-size: 0.88rem; }
    .legend ul { margin: 0.35rem 0 0; padding-left: 1.2rem; }
    section.category { margin-top: 1.75rem; page-break-inside: avoid; }
    h2 { font-size: 1.05rem; margin: 0 0 0.6rem; }
    .count { color: #71717a; font-weight: normal; }
    table { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    th, td { border: 1px solid #e4e4e7; padding: 0.45rem 0.55rem; vertical-align: top; text-align: left; }
    th { background: #f4f4f5; }
    a { color: #2563eb; }
    .empty { color: #71717a; font-size: 0.88rem; }
    .notes { color: #71717a; font-size: 0.82rem; margin-top: 0.25rem; }
    .hint { margin-top: 2rem; color: #71717a; font-size: 0.85rem; }
    @media print {
      body { margin: 0.5in; max-width: none; }
      a { color: inherit; text-decoration: none; }
      .hint { display: none; }
    }
  </style>
</head>
<body>
  <h1>Offboarding Slack flag report</h1>
  <p class="meta">
    Generated ${formatIso(report.generatedAtIso)} ·
    #${escapeHtml(report.channelName)} ·
    Source: Slack worker-review threads (${report.totalThreads} included${
      report.excludedOrgDiscussionThreads > 0
        ? `, ${report.excludedOrgDiscussionThreads} org-discussion threads excluded`
        : ""
    }${
      report.linkedDashboardUsers > 0
        ? `, ${report.linkedDashboardUsers} linked to dashboard roster`
        : ""
    }) ·
    Recent window: ${report.recentWindowDays} days
    (${formatIso(report.windowStartIso)} – ${formatIso(report.windowEndIso)}) ·
    Warn stale threshold: ${report.warnStaleDays} days ·
    ${escapeHtml(archiveNote)}
    ${report.archiveUpdatedAtIso ? ` Archive updated ${formatIso(report.archiveUpdatedAtIso)}.` : ""}
  </p>
  <div class="legend">
    <strong>Reaction legend</strong>
    <ul>
      <li>🔴 Offboard · 🟡 Warn · 🟢 Clear · 🟦 UI Contributor</li>
      <li>✅ Action completed · 🏁 Follow-up completed</li>
    </ul>
  </div>
  ${sections}
  <p class="hint">Use your browser&rsquo;s print dialog and choose <strong>Save as PDF</strong>.</p>
</body>
</html>`;
}

function openPrintWindowForHtml(html: string): void {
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

/** Opens the report in a new tab (view only, no print dialog). */
export function openOffboardingSlackFlagReportHtml(html: string): void {
  const blob = new Blob([html], { type: "text/html;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const tab = window.open(url, "_blank", "noopener,noreferrer");
  if (!tab) {
    URL.revokeObjectURL(url);
    throw new Error("Pop-up blocked. Allow pop-ups to open the report.");
  }
  tab.addEventListener("load", () => URL.revokeObjectURL(url), { once: true });
}

/** Opens print dialog so the report can be saved as a PDF (same flow as other offboarding exports). */
export function downloadOffboardingSlackFlagReportPdf(
  report: OffboardingSlackFlagReport,
): void {
  openPrintWindowForHtml(buildOffboardingSlackFlagReportHtml(report));
}

export function downloadOffboardingSlackFlagReportPdfFromHtml(html: string): void {
  openPrintWindowForHtml(html);
}
