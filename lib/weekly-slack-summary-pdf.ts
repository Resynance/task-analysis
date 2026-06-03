import { WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES } from "@/lib/weekly-slack-summary-channels";
import type {
  WeeklySlackSummaryChannelResult,
  WeeklySlackSummaryRunReport,
} from "@/lib/weekly-slack-summary-types";

export type WeeklySlackSummaryPdfInput = {
  report: Pick<
    WeeklySlackSummaryRunReport,
    | "windowDays"
    | "windowStartIso"
    | "windowEndIso"
    | "fetchedFromSlack"
    | "archiveUpdatedAtIso"
  >;
  channels: WeeklySlackSummaryChannelResult[];
  generatedAtIso?: string;
  runId?: string | null;
};

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function escapeHtmlAttr(s: string): string {
  return escapeHtml(s).replace(/`/g, "&#96;");
}

function formatWindowUtc(
  windowStartIso: string,
  windowEndIso: string,
  windowDays: number,
): string {
  const fmt = (iso: string) => {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    });
  };
  return `${fmt(windowStartIso)} – ${fmt(windowEndIso)} UTC (${windowDays} days)`;
}

function formatGeneratedAt(iso: string): string {
  const gen = new Date(iso);
  if (Number.isNaN(gen.getTime())) return escapeHtml(iso);
  return escapeHtml(
    gen.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
  );
}

/** Lightweight markdown → HTML for LLM channel summaries (headings, lists, emphasis, links). */
export function markdownSummaryToHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const parts: string[] = [];
  let listTag: "ul" | "ol" | null = null;

  const closeList = () => {
    if (listTag) {
      parts.push(`</${listTag}>`);
      listTag = null;
    }
  };

  const inline = (text: string): string => {
    let s = escapeHtml(text);
    s = s.replace(
      /\[([^\]]+)\]\(([^)]+)\)/g,
      (_m, label: string, href: string) =>
        `<a href="${escapeHtmlAttr(href)}">${escapeHtml(label)}</a>`,
    );
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    return s;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      closeList();
      const level = Math.min(4, heading[1].length + 1);
      parts.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      if (listTag !== "ul") {
        closeList();
        listTag = "ul";
        parts.push("<ul>");
      }
      parts.push(`<li>${inline(trimmed.replace(/^[-*]\s+/, ""))}</li>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      if (listTag !== "ol") {
        closeList();
        listTag = "ol";
        parts.push("<ol>");
      }
      parts.push(`<li>${inline(trimmed.replace(/^\d+\.\s+/, ""))}</li>`);
      continue;
    }

    closeList();
    parts.push(`<p>${inline(trimmed)}</p>`);
  }

  closeList();
  return parts.join("\n");
}

function channelSectionHtml(ch: WeeklySlackSummaryChannelResult): string {
  const meta = `${ch.messageCountInWindow} messages · ${ch.uniqueAuthors} authors${
    ch.transcriptTruncated
      ? ` · transcript capped at ${ch.transcriptIncluded}`
      : ""
  }`;

  const body = ch.error
    ? `<p class="error">${escapeHtml(ch.error)}</p>`
    : `<div class="summary-body">${markdownSummaryToHtml(ch.summaryMarkdown)}</div>`;

  return `
    <article class="channel">
      <h2>#${escapeHtml(ch.channelName)}</h2>
      <p class="channel-meta">${escapeHtml(meta)}</p>
      ${body}
    </article>`;
}

const PRINT_STYLES = `
  body {
    font-family: Georgia, "Times New Roman", serif;
    margin: 24px;
    color: #111827;
    line-height: 1.5;
    font-size: 11pt;
  }
  h1 { margin: 0 0 8px; font-family: Arial, Helvetica, sans-serif; font-size: 20pt; }
  h2 {
    font-family: Arial, Helvetica, sans-serif;
    font-size: 14pt;
    margin: 28px 0 6px;
    padding-bottom: 4px;
    border-bottom: 1px solid #d1d5db;
    page-break-after: avoid;
  }
  h3 { font-size: 12pt; margin: 16px 0 6px; page-break-after: avoid; }
  h4 { font-size: 11pt; margin: 12px 0 4px; page-break-after: avoid; }
  .meta { color: #4b5563; font-size: 9pt; margin-bottom: 20px; font-family: Arial, Helvetica, sans-serif; }
  .meta p { margin: 3px 0; }
  .channel-meta {
    font-size: 9pt;
    color: #6b7280;
    margin: 0 0 12px;
    font-family: Arial, Helvetica, sans-serif;
  }
  article.channel {
    margin-bottom: 28px;
    page-break-inside: avoid;
  }
  .summary-body p { margin: 0 0 10px; }
  .summary-body ul, .summary-body ol { margin: 0 0 10px 20px; padding: 0; }
  .summary-body li { margin-bottom: 4px; }
  .summary-body a { color: #b45309; }
  .error {
    color: #b91c1c;
    font-family: Arial, Helvetica, sans-serif;
    font-size: 10pt;
  }
  .hint {
    margin-top: 24px;
    padding: 8px 10px;
    font-size: 8.5pt;
    color: #6b7280;
    font-family: Arial, Helvetica, sans-serif;
    border: 1px dashed #d1d5db;
    border-radius: 4px;
  }
  @page { size: A4; margin: 14mm; }
  @media print {
    body { margin: 0; }
    .hint { display: none; }
    article.channel { page-break-inside: avoid; }
  }
`;

export function buildWeeklySlackSummaryPdfHtml(input: WeeklySlackSummaryPdfInput): string {
  const generatedAtIso = input.generatedAtIso ?? new Date().toISOString();
  const { report } = input;
  const ordered = WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES.flatMap((name) => {
    const ch = input.channels.find((c) => c.channelName === name);
    return ch ? [ch] : [];
  });

  const channelsHtml =
    ordered.length > 0
      ? ordered.map(channelSectionHtml).join("")
      : `<p class="meta">No channels selected.</p>`;

  const runLine = input.runId?.trim()
    ? `<p>Run id: ${escapeHtml(input.runId.trim().slice(0, 8))}…</p>`
    : "";

  const archiveLine = report.archiveUpdatedAtIso
    ? `<p>Archive updated: ${formatGeneratedAt(report.archiveUpdatedAtIso)}</p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Weekly Slack summary</title>
  <style>${PRINT_STYLES}</style>
</head>
<body>
  <h1>Weekly Slack summary</h1>
  <div class="meta">
    <p>Generated: ${formatGeneratedAt(generatedAtIso)}</p>
    <p>Window: ${escapeHtml(formatWindowUtc(report.windowStartIso, report.windowEndIso, report.windowDays))}</p>
    <p>Channels in this PDF: ${ordered.length}</p>
    ${report.fetchedFromSlack ? "<p>Source: refreshed from Slack</p>" : ""}
    ${archiveLine}
    ${runLine}
  </div>
  ${channelsHtml}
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
export function openWeeklySlackSummaryPdf(input: WeeklySlackSummaryPdfInput): void {
  const html = buildWeeklySlackSummaryPdfHtml(input);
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
