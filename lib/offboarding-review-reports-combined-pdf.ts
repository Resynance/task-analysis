/** Client-safe: merge offboarding HTML reports into one printable document. */

import type { OffboardingReviewSeniorFlagDetail } from "@/lib/offboarding-review-senior-flag-notes";
import { fleetTaskUrl } from "@/lib/senior-review-flags-shared";

export type OffboardingCombinedReportSection = {
  filename: string;
  label: string;
  html: string;
};

export type OffboardingCombinedReportsHtmlInput = {
  generatedAtIso: string;
  userId: string;
  email: string | null;
  displayName: string | null;
  flagReason?: string | null;
  flaggedBy?: string | null;
  reviewerNotes?: string | null;
  seniorFlagDetails?: OffboardingReviewSeniorFlagDetail[];
  flaggedTaskIds?: string[];
  sections: OffboardingCombinedReportSection[];
};

const REPORT_ENTRY_LABELS: Record<string, string> = {
  "authenticity-report.html": "Authenticity report",
  "pangram-writer-authenticity-report.html": "Pangram authenticity report (task writers)",
  "similarity-report.html": "Similarity analysis",
  "templating-report.html": "Templating analysis",
  "expert-aht-report.html": "First-draft AHT & Fleet profile",
  "feedback-follow-through-report.html": "Revision feedback follow-through",
  "high-rejection-report.html": "High task rejection",
  "tasks.html": "Tasks export",
  "recent-tasks.html": "Recent production tasks",
};

export function offboardingReportEntryLabel(filename: string): string {
  return REPORT_ENTRY_LABELS[filename] ?? filename;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatGeneratedAt(iso: string): string {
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

function slugFromFilename(filename: string): string {
  return filename.replace(/\.html$/i, "").replace(/[^a-z0-9]+/gi, "-");
}

/** Remove provider/model metadata from embedded report sections (e.g. authenticity). */
export function stripReportProviderMeta(html: string): string {
  return html
    .replace(/\s*·\s*Provider:\s*[^<\n]+/gi, "")
    .replace(/(?:<br\s*\/?>\s*)Provider:\s*[^<\n]+/gi, "");
}

export function extractReportDocumentParts(html: string): {
  styles: string[];
  body: string;
} {
  const styles = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((match) => match[1]?.trim() ?? "")
    .filter(Boolean);
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let body = bodyMatch?.[1]?.trim() ?? html.trim();
  body = body.replace(/<p class="hint">[\s\S]*?<\/p>/gi, "");
  body = stripReportProviderMeta(body);
  return { styles, body };
}

const COMBINED_PRINT_STYLES = `
  @page { size: A4; margin: 14mm; }
  body {
    color: #18181b;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
    font-size: 10.5pt;
    line-height: 1.45;
    margin: 0;
    padding: 10mm 12mm;
  }
  h1 { font-size: 18pt; margin: 0 0 5pt; }
  h2 {
    border-bottom: 1px solid #e4e4e7;
    font-size: 12pt;
    margin: 18pt 0 8pt;
    padding-bottom: 4pt;
  }
  h3 {
    color: #52525b;
    font-size: 10pt;
    margin: 10pt 0 5pt;
    text-transform: uppercase;
    letter-spacing: 0.04em;
  }
  p { margin: 6pt 0; }
  ul { margin: 4pt 0 8pt 16pt; padding: 0; }
  code {
    background: #f4f4f5;
    border-radius: 3px;
    font-size: 9pt;
    padding: 1px 4px;
  }
  .meta { color: #52525b; font-size: 9.5pt; margin-bottom: 14pt; }
  .combined-cover { margin-bottom: 24pt; page-break-after: always; }
  .combined-cover ol { margin-top: 8pt; }
  .combined-flag-context {
    border: 1px solid #e4e4e7;
    border-radius: 8px;
    margin-top: 14pt;
    padding: 10pt 12pt;
  }
  .combined-flag-context ul { margin-top: 6pt; }
  .combined-flag-context li { margin: 3pt 0; }
  .combined-flag-context a { color: #18181b; text-decoration: none; }
  .combined-flag-detail {
    border-top: 1px solid #e4e4e7;
    margin-top: 10pt;
    padding-top: 10pt;
  }
  .combined-flag-detail:first-child {
    border-top: 0;
    margin-top: 0;
    padding-top: 0;
  }
  .combined-reviewer-note {
    background: #fafafa;
    border-left: 3px solid #d4d4d8;
    margin-top: 6pt;
    padding: 8pt 10pt;
    white-space: pre-wrap;
  }
  .combined-report-section { page-break-before: always; }
  .combined-section-banner {
    border-bottom: 2px solid #d4d4d8;
    margin: 0 0 14pt;
    padding-bottom: 6pt;
  }
  .combined-section-label {
    color: #3f3f46;
    font-size: 9pt;
    font-weight: 700;
    letter-spacing: 0.08em;
    margin: 0;
    text-transform: uppercase;
  }
  .combined-section-body {
    max-width: 100%;
    min-width: 0;
  }
  .combined-section-body pre,
  .combined-section-body .prompt,
  .combined-section-body .writer-notes,
  .combined-section-body .source-note,
  .combined-section-body .feedback-body {
    max-width: 100%;
    min-width: 0;
    overflow-wrap: anywhere;
    white-space: pre-wrap;
    word-break: break-word;
  }
  .combined-section-body .timeline,
  .combined-section-body .timeline-entry,
  .combined-section-body .task,
  .combined-section-body article {
    max-width: 100%;
    min-width: 0;
  }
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

function renderFlaggedTasksList(taskIds: string[]): string {
  if (taskIds.length === 0) return "";
  const items = taskIds
    .map((taskId) => {
      const href = fleetTaskUrl(taskId, taskId);
      return `<li><a href="${escapeHtml(href)}"><code>${escapeHtml(taskId)}</code></a></li>`;
    })
    .join("\n");
  return `<h3>Included flagged tasks (${taskIds.length})</h3>
    <ul>${items}</ul>`;
}

function renderSeniorFlagDetails(
  details: OffboardingReviewSeniorFlagDetail[],
): string {
  if (details.length === 0) return "";

  return details
    .map((detail) => {
      const parts = [
        `<div class="combined-flag-detail">`,
        `<h3>Flag reason</h3><p>${escapeHtml(detail.reason)}</p>`,
        `<h3>Flagged by</h3><p>${escapeHtml(detail.flaggedBy)}</p>`,
      ];
      if (detail.reviewerNote?.trim()) {
        parts.push(
          `<h3>Reviewer note</h3><div class="combined-reviewer-note">${escapeHtml(detail.reviewerNote.trim())}</div>`,
        );
      }
      parts.push("</div>");
      return parts.join("\n");
    })
    .join("\n");
}

function renderLegacyFlagContext(input: {
  flagReason: string | null;
  flaggedBy: string | null;
  reviewerNotes: string | null;
}): string {
  const parts: string[] = [];
  if (input.flagReason) {
    parts.push(`<h3>Flag reason</h3><p>${escapeHtml(input.flagReason)}</p>`);
  }
  if (input.flaggedBy) {
    parts.push(`<h3>Flagged by</h3><p>${escapeHtml(input.flaggedBy)}</p>`);
  }
  if (input.reviewerNotes) {
    parts.push(
      `<h3>Reviewer note</h3><div class="combined-reviewer-note">${escapeHtml(input.reviewerNotes)}</div>`,
    );
  }
  return parts.join("\n");
}

export function buildOffboardingCombinedReportsHtml(
  input: OffboardingCombinedReportsHtmlInput,
): string {
  const subject =
    input.displayName?.trim() ||
    input.email?.trim() ||
    input.userId;
  const generatedText = formatGeneratedAt(input.generatedAtIso);
  const flagReason = input.flagReason?.trim() || null;
  const flaggedBy = input.flaggedBy?.trim() || null;
  const reviewerNotes = input.reviewerNotes?.trim() || null;
  const seniorFlagDetails = input.seniorFlagDetails ?? [];
  const flaggedTaskIds = (input.flaggedTaskIds ?? [])
    .map((taskId) => taskId.trim())
    .filter(Boolean);
  const flagDetailsHtml =
    seniorFlagDetails.length > 0
      ? renderSeniorFlagDetails(seniorFlagDetails)
      : renderLegacyFlagContext({ flagReason, flaggedBy, reviewerNotes });
  const flagContextBlock =
    flagDetailsHtml || flaggedTaskIds.length > 0
      ? `<div class="combined-flag-context">
    ${flagDetailsHtml}
    ${renderFlaggedTasksList(flaggedTaskIds)}
  </div>`
      : "";
  const mergedStyles: string[] = [];
  const sectionHtml: string[] = [];

  for (const section of input.sections) {
    const { styles, body } = extractReportDocumentParts(section.html);
    mergedStyles.push(...styles);
    sectionHtml.push(`<section class="combined-report-section" id="${escapeHtml(slugFromFilename(section.filename))}">
  <div class="combined-section-banner">
    <p class="combined-section-label">${escapeHtml(section.label)}</p>
  </div>
  <div class="combined-section-body">${body}</div>
</section>`);
  }

  const tocItems = input.sections
    .map(
      (section) =>
        `<li><a href="#${escapeHtml(slugFromFilename(section.filename))}">${escapeHtml(section.label)}</a></li>`,
    )
    .join("\n");

  const stylesBlock = [COMBINED_PRINT_STYLES, ...mergedStyles].join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Offboarding combined reports — ${escapeHtml(subject)}</title>
<style>${stylesBlock}</style>
</head>
<body>
  <section class="combined-cover">
    <h1>Offboarding review — combined reports</h1>
    <p class="meta">${escapeHtml(subject)} · user_id: ${escapeHtml(input.userId)}${input.email ? ` · ${escapeHtml(input.email)}` : ""}</p>
    <p class="meta">Generated: ${escapeHtml(generatedText)} · ${input.sections.length} report section${input.sections.length === 1 ? "" : "s"}</p>
    ${flagContextBlock}
    <h2>Included reports</h2>
    <ol>${tocItems}</ol>
  </section>
  ${sectionHtml.join("\n")}
  <p class="hint">Use your browser&rsquo;s print dialog and choose <strong>Save as PDF</strong> to download one combined PDF.</p>
</body>
</html>`;
}

export function downloadOffboardingCombinedReportsPdf(html: string): void {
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
