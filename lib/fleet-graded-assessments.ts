import { readFileSync } from "node:fs";

import { getGradedAssessmentsJsonAbsolute } from "@/lib/repo-paths";

/** One rubric row parsed from `/work/assessments/grade/{id}` (best-effort). */
export type FleetGradeCriterionDetail = {
  title: string;
  earned: number | null;
  possible: number | null;
  response: string | null;
  feedback: string | null;
};

/** Full detail page scrape; empty `criteria` when unauthenticated HTML or unrecognized markup. */
export type FleetGradedAssessmentDetail = {
  criteria: FleetGradeCriterionDetail[];
  /** Hint when Fleet returned login/redirect or the parser found nothing actionable. */
  parseNote?: string;
};

/** One row from the Fleet grading list HTML (`/work/assessments/grade/`). */
export type FleetGradedAssessmentRow = {
  assessmentId: string;
  writerName: string | null;
  writerEmail: string | null;
  cohortLabel: string | null;
  /** Full submitted prompt when the list table includes the “Submitted prompt” column (HAR / SSR). */
  submittedPrompt?: string | null;
  scoreNumerator: number | null;
  scoreDenominator: number | null;
  gradedAtIso: string | null;
  /** e.g. `/work/assessments/grade/{id}` */
  gradePath: string;
  /** Present after `fetch-fleet-graded-assessments --with-details`; omitted in older exports. */
  detail?: FleetGradedAssessmentDetail | null;
};

export type FleetGradedAssessmentsExport = {
  exportedAt: string;
  sourceUrl: string;
  baseUrl: string;
  rowCount: number;
  /** When non-empty, export was filtered to these emails (lowercase). */
  emailFilter: string[];
  /** First N rows kept after filtering (omit or null when not limited). */
  fetchLimit: number | null;
  /** Whether per-row detail pages were requested (omit or false for list-only exports). */
  withDetails?: boolean;
  assessments: FleetGradedAssessmentRow[];
};

function parseScoreCell(raw: string): { num: number | null; den: number | null } {
  const m = raw.trim().match(/^(\d+)\s*\/\s*(\d+)$/);
  if (!m) return { num: null, den: null };
  return { num: Number(m[1]), den: Number(m[2]) };
}

/** Decode common entities in HTML attribute values (e.g. prompt `title="…"`). */
export function decodeFleetHtmlAttributeText(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&#x27;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number.parseInt(n, 10)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, h) => String.fromCodePoint(Number.parseInt(h, 16)))
    .replace(/&nbsp;/g, " ");
}

type HarLogEntry = {
  _resourceType?: string;
  request?: { url?: string; method?: string };
  response?: { content?: { mimeType?: string; text?: string } };
};

/**
 * Returns the largest `text/html` document body for `https://…/work/assessments/grade` (list page),
 * or null. Use with DevTools-exported HAR after loading the grading queue.
 */
export function extractFleetGradedAssessmentsListHtmlFromHarJson(har: unknown): string | null {
  const entries = (har as { log?: { entries?: HarLogEntry[] } })?.log?.entries;
  if (!Array.isArray(entries)) return null;
  let best: string | null = null;
  let bestLen = 0;
  for (const e of entries) {
    const url = e.request?.url;
    if (!url || typeof url !== "string") continue;
    let pathname: string;
    try {
      pathname = new URL(url).pathname;
    } catch {
      continue;
    }
    if (pathname !== "/work/assessments/grade") continue;
    const text = e.response?.content?.text;
    if (!text || typeof text !== "string") continue;
    const mime = e.response?.content?.mimeType ?? "";
    const isHtmlDoc =
      e._resourceType === "document" || /text\/html/i.test(mime) || mime === "";
    if (!isHtmlDoc) continue;
    if (text.length > bestLen) {
      bestLen = text.length;
      best = text;
    }
  }
  return best;
}

/**
 * Merge a freshly parsed list (e.g. from HAR) into an existing export: same `assessmentId` keeps
 * `detail` (rubric) from the prior row; list fields and `submittedPrompt` come from `listRows`.
 * Rows only present in `existing` are dropped — the list is authoritative.
 */
export function mergeFleetGradedAssessmentListIntoExport(
  existing: FleetGradedAssessmentsExport | null,
  listRows: FleetGradedAssessmentRow[],
  opts: { sourceUrl?: string } = {},
): FleetGradedAssessmentsExport {
  const byId = new Map<string, FleetGradedAssessmentRow>();
  if (existing?.assessments) {
    for (const r of existing.assessments) {
      byId.set(r.assessmentId.toLowerCase(), r);
    }
  }

  const merged: FleetGradedAssessmentRow[] = listRows.map((row) => {
    const prev = byId.get(row.assessmentId.toLowerCase());
    if (!prev) return row;
    return {
      ...row,
      detail: prev.detail,
    };
  });

  const baseUrl = existing?.baseUrl ?? "https://www.fleetai.com";
  const withDetails =
    merged.some((r) => r.detail != null) || Boolean(existing?.withDetails);

  return {
    exportedAt: new Date().toISOString(),
    sourceUrl:
      opts.sourceUrl ??
      existing?.sourceUrl ??
      `${baseUrl.replace(/\/$/, "")}/work/assessments/grade/`,
    baseUrl,
    rowCount: merged.length,
    emailFilter: existing?.emailFilter ?? [],
    fetchLimit: existing?.fetchLimit ?? null,
    withDetails,
    assessments: merged,
  };
}

const FLIGHT_LITERAL_NEEDLE = '.push([1,"';

/** Unescape a JS string literal body from Next flight `push([1,"…"])` segments. */
function unescapeFlightStringLiteral(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const c = raw[i]!;
    if (c !== "\\" || i + 1 >= raw.length) {
      out += c;
      continue;
    }
    const n = raw[i + 1]!;
    if (n === "n") {
      out += "\n";
      i += 1;
      continue;
    }
    if (n === "r") {
      out += "\r";
      i += 1;
      continue;
    }
    if (n === "t") {
      out += "\t";
      i += 1;
      continue;
    }
    if (n === '"') {
      out += '"';
      i += 1;
      continue;
    }
    if (n === "\\") {
      out += "\\";
      i += 1;
      continue;
    }
    if (n === "u" && /^u[0-9a-fA-F]{4}/.test(raw.slice(i + 1, i + 6))) {
      const hex = raw.slice(i + 2, i + 6);
      out += String.fromCodePoint(Number.parseInt(hex, 16));
      i += 5;
      continue;
    }
    out += n;
    i += 1;
  }
  return out;
}

function extractNextFlightStringLiterals(html: string): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < html.length) {
    const start = html.indexOf(FLIGHT_LITERAL_NEEDLE, i);
    if (start === -1) break;
    let j = start + FLIGHT_LITERAL_NEEDLE.length;
    let buf = "";
    while (j < html.length) {
      const c = html[j]!;
      if (c === "\\") {
        if (j + 1 >= html.length) break;
        buf += html[j]! + html[j + 1]!;
        j += 2;
        continue;
      }
      if (c === '"' && html.slice(j, j + 3) === '"])') {
        out.push(unescapeFlightStringLiteral(buf));
        i = j + 3;
        break;
      }
      buf += c;
      j += 1;
    }
    if (j >= html.length) break;
  }
  return out;
}

function stripHtmlMinimal(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Next.js App Router embeds default `notFound` titles in flight payloads alongside real routes — never treat as rubric. */
function isNextEmbeddedNotFoundText(text: string): boolean {
  const t = text.trim();
  if (!t) return false;
  if (/^404:\s*this page could not be found\.?$/i.test(t)) return true;
  if (/^this page could not be found\.?$/i.test(t)) return true;
  if (/\b404\b/i.test(t) && /could not be found/i.test(t) && t.length < 120) return true;
  return false;
}

function criterionLooksLikeNextNotFoundShell(c: FleetGradeCriterionDetail): boolean {
  if (isNextEmbeddedNotFoundText(c.title)) return true;
  if (c.response && isNextEmbeddedNotFoundText(c.response)) return true;
  const blob = `${c.title} ${c.response ?? ""}`.toLowerCase();
  return blob.includes("404:") && blob.includes("could not be found");
}

function dropNextNotFoundCriteria(criteria: FleetGradeCriterionDetail[]): FleetGradeCriterionDetail[] {
  return criteria.filter((c) => !criterionLooksLikeNextNotFoundShell(c));
}

/** Remove not-found noise from stored JSON (older exports paired 404 copy with stray scores). */
export function sanitizeFleetGradedAssessmentDetail(
  detail: FleetGradedAssessmentDetail | null | undefined,
): FleetGradedAssessmentDetail | null | undefined {
  if (!detail) return detail;
  if (!Array.isArray(detail.criteria)) return detail;
  const criteria = dropNextNotFoundCriteria(detail.criteria);
  if (criteria.length === detail.criteria.length) return detail;
  const parseNote =
    criteria.length > 0
      ? detail.parseNote
      : (detail.parseNote ??
        "Only Next.js not-found placeholders were stored for this row; re-fetch with --with-details after the parser update, or capture rubric from a hydrated browser.");
  return { ...detail, criteria, parseNote };
}

function parseDetailHeadingAndAnswerBlocks(html: string): FleetGradeCriterionDetail[] {
  const criteria: FleetGradeCriterionDetail[] = [];
  const blockRe =
    /<div[^>]*class="[^"]*(?:font-medium|font-semibold)[^"]*"[^>]*>([^<]*)<\/div>[\s\S]*?whitespace-pre-wrap[^>]*>([\s\S]*?)<\/[^>]+>[\s\S]{0,4000}?class="[^"]*tabular-nums[^"]*"[^>]*>(\d+)\s*\/\s*(\d+)</gi;

  let m: RegExpExecArray | null;
  while ((m = blockRe.exec(html)) !== null) {
    const title = stripHtmlMinimal(m[1] ?? "").trim();
    const body = stripHtmlMinimal(m[2] ?? "").trim();
    const earned = Number(m[3]);
    const possible = Number(m[4]);
    if (!title && !body) continue;
    if (!Number.isFinite(earned) || !Number.isFinite(possible)) continue;

    criteria.push({
      title: title || "(criterion)",
      earned,
      possible,
      response: body || null,
      feedback: null,
    });
  }
  return criteria;
}

function parseDetailFromFlightBlob(blob: string): FleetGradeCriterionDetail[] {
  type ChildPiece = { idx: number; text: string };
  const children: ChildPiece[] = [];
  const chRe = /"children":"((?:[^"\\]|\\.)*)"/g;
  let mx: RegExpExecArray | null;
  while ((mx = chRe.exec(blob)) !== null) {
    const text = unescapeFlightStringLiteral(mx[1] ?? "").replace(/\s+/g, " ").trim();
    if (text.length < 25) continue;
    if (isNextEmbeddedNotFoundText(text)) continue;
    if (/^\$/.test(text)) continue;
    if (/^https?:\/\//i.test(text)) continue;
    if (/^\/_next\//.test(text)) continue;
    if (/^[\d.]+\s*\/\s*[\d.]+$/.test(text)) continue;
    children.push({ idx: mx.index, text });
  }

  type ScoreHit = { idx: number; earned: number; possible: number };
  const scores: ScoreHit[] = [];
  const scoreRe = /\b(\d{1,3})\s*\/\s*(\d{1,3})\b/g;
  while ((mx = scoreRe.exec(blob)) !== null) {
    const earned = Number(mx[1]);
    const possible = Number(mx[2]);
    if (possible === 0 || possible > 200 || earned > possible) continue;
    scores.push({ idx: mx.index, earned, possible });
  }

  const deduped: ScoreHit[] = [];
  for (const s of scores) {
    const prev = deduped[deduped.length - 1];
    if (!prev || s.idx - prev.idx > 40) deduped.push(s);
  }

  const criteria: FleetGradeCriterionDetail[] = [];
  for (const s of deduped) {
    const before = children.filter((c) => c.idx < s.idx);
    const answerPiece = before.pop();
    const titlePiece = before.pop();
    if (!answerPiece?.text || !titlePiece?.text) continue;
    criteria.push({
      title:
        titlePiece.text.length <= 220 ? titlePiece.text : `${titlePiece.text.slice(0, 217)}…`,
      response: answerPiece.text,
      earned: s.earned,
      possible: s.possible,
      feedback: null,
    });
  }

  return criteria;
}

export function parseFleetGradedAssessmentDetailHtml(html: string): FleetGradedAssessmentDetail {
  const loginGate =
    /NEXT_REDIRECT[\s\S]*\/login/i.test(html) ||
    /\/login\?next=%2Fwork%2Fassessments%2Fgrade/i.test(html);
  if (loginGate) {
    return {
      criteria: [],
      parseNote: "Fleet returned a login redirect — use a fresh session cookie.",
    };
  }

  const notFoundNoise = /404:\s*This page could not be found/i.test(html);

  const fromMarkup = dropNextNotFoundCriteria(parseDetailHeadingAndAnswerBlocks(html));
  if (fromMarkup.length > 0) {
    return { criteria: fromMarkup };
  }

  const flightChunks = extractNextFlightStringLiterals(html).join("\n");
  const fromFlight = dropNextNotFoundCriteria(parseDetailFromFlightBlob(flightChunks));
  if (fromFlight.length > 0) {
    return { criteria: fromFlight };
  }

  return {
    criteria: [],
    parseNote: notFoundNoise
      ? "The fetched HTML only included Next.js not-found placeholders; the grading rubric is loaded in the browser. Save `document.documentElement.outerHTML` after the rubric renders, then run `npm run fleet:ingest-grade-dom -- --input path/to/saved.html --merge-export`."
      : "No rubric blocks found — Fleet may have changed markup, or use --with-details with a logged-in cookie.",
  };
}

const GRADING_SECTION_RE =
  /<section[^>]*\bid="grading-q-([0-9a-f-]{36})"[^>]*>([\s\S]*?)<\/section>/gi;

function decodeMinimalEntities(raw: string): string {
  return raw
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripTagsMinimal(raw: string): string {
  return decodeMinimalEntities(
    raw
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n")
      .replace(/<\/tr>/gi, "\n")
      .replace(/<\/div>/gi, "\n")
      .replace(/<[^>]+>/g, " ")
      .replace(/[ \t]+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim(),
  );
}

function firstCapture(html: string, re: RegExp): string | null {
  const m = html.match(re);
  const v = m?.[1];
  if (!v) return null;
  const s = stripTagsMinimal(v).trim();
  return s || null;
}

/** UUID from hydrated grade page path (`/work/assessments/grade/{uuid}`). */
export function extractFleetAssessmentIdFromSavedDomHtml(html: string): string | null {
  const m = html.match(/\/work\/assessments\/grade\/([0-9a-f-]{36})/i);
  return m?.[1] ?? null;
}

function extractQuestionOrdinal(sectionHtml: string): number | null {
  const m = sectionHtml.match(/Question\s+(\d+)/);
  if (!m) return null;
  const n = Number.parseInt(m[1]!, 10);
  return Number.isFinite(n) ? n : null;
}

/** Score in the Question header (`tabular-nums` beside title). */
function extractSectionHeaderScore(sectionHtml: string): { earned: number; possible: number } | null {
  const m = sectionHtml.match(
    /justify-between[^>]*>[\s\S]{0,2000}?class="[^"]*tabular-nums[^"]*"[^>]*>\s*(\d+)\s*\/\s*(\d+)\s*</,
  );
  if (!m) return null;
  const earned = Number(m[1]);
  const possible = Number(m[2]);
  if (!Number.isFinite(earned) || !Number.isFinite(possible) || earned > possible) return null;
  return { earned, possible };
}

/** Overall LLM breakdown score (`LLM grade` card). */
function extractLlmHeaderScore(sectionHtml: string): { earned: number; possible: number } | null {
  const ai = sectionHtml.indexOf("LLM grade");
  if (ai === -1) return null;
  const chunk = sectionHtml.slice(ai, ai + 1500);
  const m = chunk.match(/font-mono[^>]*>\s*(\d+)\s*\/\s*(\d+)\s*</);
  if (!m) return null;
  const earned = Number(m[1]);
  const possible = Number(m[2]);
  if (!Number.isFinite(earned) || !Number.isFinite(possible) || earned > possible) return null;
  return { earned, possible };
}

function extractRubricText(sectionHtml: string): string | null {
  return firstCapture(
    sectionHtml,
    /uppercase tracking-wide">\s*Rubric\s*<\/div>\s*<div[^>]*class="[^"]*whitespace-pre-wrap[^"]*"[^>]*>([\s\S]*?)<\/div>/,
  );
}

function extractApplicantAnswer(sectionHtml: string): string | null {
  return firstCapture(
    sectionHtml,
    /Applicant's answer\s*<\/div>\s*<div class="whitespace-pre-wrap[^>]*>([\s\S]*?)<\/div>/,
  );
}

function extractStemPrompt(sectionHtml: string): string | null {
  return firstCapture(
    sectionHtml,
    /whitespace-pre-wrap rounded-md border bg-neutral-50[^>]*>([\s\S]*?)<\/div>/,
  );
}

function extractLlmSummaryFeedback(sectionHtml: string): string | null {
  const needle = ">Summary</div>";
  const i = sectionHtml.indexOf(needle);
  if (i === -1) return null;
  let tail = sectionHtml.slice(i + needle.length);
  const end = tail.search(/<div class="flex items-center justify-between border-t/);
  if (end !== -1) tail = tail.slice(0, end);
  const s = stripTagsMinimal(tail).trim();
  return s || null;
}

function extractMcqSelectionsText(sectionHtml: string): string | null {
  const lines: string[] = [];
  const re =
    /<div class="[^"]*flex[^"]*items-start[^"]*"[^>]*>[\s\S]*?Selected ✓[\s\S]*?<span>([^<]+)<\/span>/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(sectionHtml)) !== null) {
    const line = stripTagsMinimal(m[1] ?? "").trim();
    if (line) lines.push(line);
  }
  return lines.length ? lines.map((s) => `• ${s}`).join("\n") : null;
}

function extractMatrixTableText(sectionHtml: string): string | null {
  const ti = sectionHtml.indexOf('<table class="w-full border-collapse');
  if (ti === -1) return null;
  const frag = sectionHtml.slice(ti, ti + 12000);
  const end = frag.indexOf("</table>");
  if (end === -1) return null;
  const text = stripTagsMinimal(frag.slice(0, end + 8));
  return text.length >= 15 ? text : null;
}

function extractLlmSubcriteria(sectionHtml: string): FleetGradeCriterionDetail[] {
  const ai = sectionHtml.indexOf("LLM grade");
  if (ai === -1) return [];
  const slice = sectionHtml.slice(ai, ai + 25_000);
  const divider = slice.indexOf("divide-y divide-border");
  if (divider === -1) return [];
  const block = slice.slice(divider, divider + 20_000);
  const rows: FleetGradeCriterionDetail[] = [];
  const rowRe =
    /<span class="font-medium truncate">([^<]+)<\/span>[\s\S]*?<span class="[^"]*font-mono[^"]*"[^>]*>\s*(\d+)\s*\/\s*(\d+)\s*</g;
  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(block)) !== null) {
    const title = stripTagsMinimal(m[1] ?? "").trim();
    const earned = Number(m[2]);
    const possible = Number(m[3]);
    if (!title || !Number.isFinite(earned) || !Number.isFinite(possible) || earned > possible) continue;
    rows.push({ title, earned, possible, response: null, feedback: null });
  }
  return rows;
}

function buildSectionResponseBlob(sectionHtml: string, stem: string | null): string {
  const parts: string[] = [];
  if (stem) parts.push(`Prompt:\n${stem}`);
  const rub = extractRubricText(sectionHtml);
  if (rub) parts.push(`Rubric:\n${rub}`);
  const app = extractApplicantAnswer(sectionHtml);
  if (app) parts.push(`Applicant's answer:\n${app}`);
  const mcq = extractMcqSelectionsText(sectionHtml);
  if (mcq) parts.push(`Selected:\n${mcq}`);
  const matrix = extractMatrixTableText(sectionHtml);
  if (matrix) parts.push(`Response grid:\n${matrix}`);
  return parts.join("\n\n").trim() || stripTagsMinimal(sectionHtml).slice(0, 4000);
}

/**
 * Parses a **saved hydrated DOM** from a Fleet grading page (`document.documentElement.outerHTML`).
 * Expects `<section id="grading-q-{uuid}" …>` blocks as rendered in production.
 */
export function parseFleetGradedAssessmentSavedDomHtml(html: string): FleetGradedAssessmentDetail {
  const criteriaOut: FleetGradeCriterionDetail[] = [];
  GRADING_SECTION_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = GRADING_SECTION_RE.exec(html)) !== null) {
    const sectionHtml = m[2] ?? "";
    const ordinal = extractQuestionOrdinal(sectionHtml);
    const stem = extractStemPrompt(sectionHtml);
    const responseBlob = buildSectionResponseBlob(sectionHtml, stem);
    const subs = extractLlmSubcriteria(sectionHtml);
    const summaryFb = extractLlmSummaryFeedback(sectionHtml);

    if (subs.length > 0) {
      const qLabel = ordinal != null ? `Q${ordinal}` : "Question";
      for (let i = 0; i < subs.length; i += 1) {
        const sc = subs[i]!;
        const isLast = i === subs.length - 1;
        const isFirst = i === 0;
        criteriaOut.push({
          title: `${qLabel} — ${sc.title}`,
          earned: sc.earned,
          possible: sc.possible,
          response: isFirst ? responseBlob : null,
          feedback: isLast ? summaryFb : null,
        });
      }
      continue;
    }

    const headerScore = extractSectionHeaderScore(sectionHtml);
    const llmOnly = extractLlmHeaderScore(sectionHtml);
    const pair = headerScore ?? llmOnly;
    const qLabel =
      ordinal != null ? `Question ${ordinal}${stem ? `: ${stem.slice(0, 120)}${stem.length > 120 ? "…" : ""}` : ""}` : `Question block ${criteriaOut.length + 1}`;

    criteriaOut.push({
      title: qLabel,
      earned: pair?.earned ?? null,
      possible: pair?.possible ?? null,
      response: responseBlob,
      feedback: summaryFb,
    });
  }

  if (criteriaOut.length === 0) {
    return {
      criteria: [],
      parseNote:
        "No `<section id=\"grading-q-…\">` blocks found — save `document.documentElement.outerHTML` from the grade tab after rubric renders.",
    };
  }

  return {
    criteria: criteriaOut,
    parseNote: `Parsed ${criteriaOut.length} criterion row(s) from saved Fleet grading DOM.`,
  };
}

/** Pull full prompt text from the list-row prompt cell (`title` on the muted prompt box). */
export function extractSubmittedPromptFromListRowHtml(inner: string): string | null {
  const titleFirst = inner.match(
    /<div\s+title="([^"]*)"\s+[^>]*class="[^"]*\bbg-muted\b/i,
  );
  if (titleFirst?.[1]) {
    const s = decodeFleetHtmlAttributeText(titleFirst[1]).trim();
    return s || null;
  }
  const classFirst = inner.match(
    /<div\s+[^>]*class="[^"]*\bbg-muted[^"]*"[^>]*\btitle="([^"]*)"/i,
  );
  if (classFirst?.[1]) {
    const s = decodeFleetHtmlAttributeText(classFirst[1]).trim();
    return s || null;
  }
  return null;
}

/**
 * Parses the server-rendered table on `/work/assessments/grade/`.
 * Supports `tr.border-b` and `tr.border-b.align-top`, with optional “Submitted prompt” column
 * (`div[title]` + line-clamp) ahead of the auto-score cell.
 */
export function parseFleetGradedAssessmentsListHtml(html: string): FleetGradedAssessmentRow[] {
  const out: FleetGradedAssessmentRow[] = [];
  const trRe = /<tr[^>]*\bclass="[^"]*\bborder-b\b[^"]*"[^>]*>([\s\S]*?)<\/tr>/gi;
  let m: RegExpExecArray | null;
  while ((m = trRe.exec(html)) !== null) {
    const inner = m[1];
    const idMatch = inner.match(/href="\/work\/assessments\/grade\/([0-9a-f-]{36})"/i);
    if (!idMatch) continue;

    const nameMatch = inner.match(/class="font-medium">([^<]*)<\/div>/);
    const emailMatch = inner.match(/text-muted-foreground">([^<]*)<\/div>/);
    const cohortMatch = inner.match(/<\/div><\/td><td class="py-3 pr-4">([^<]*)<\/td>/);
    const scoreCellMatch = inner.match(/tabular-nums">([^<]+)<\/td>/);
    const timeMatch = inner.match(/dateTime="([^"]+)"/);
    const submittedPrompt = extractSubmittedPromptFromListRowHtml(inner);

    const email = emailMatch?.[1]?.trim() || null;
    const { num, den } = scoreCellMatch
      ? parseScoreCell(scoreCellMatch[1])
      : { num: null, den: null };

    out.push({
      assessmentId: idMatch[1],
      writerName: nameMatch?.[1]?.trim() || null,
      writerEmail: email?.includes("@") ? email : null,
      cohortLabel: cohortMatch?.[1]?.trim() || null,
      submittedPrompt,
      scoreNumerator: num,
      scoreDenominator: den,
      gradedAtIso: timeMatch?.[1]?.trim() || null,
      gradePath: `/work/assessments/grade/${idMatch[1]}`,
    });
  }
  return out;
}

export function loadGradedAssessmentsExport(): FleetGradedAssessmentsExport | null {
  const abs = getGradedAssessmentsJsonAbsolute();
  let raw: string;
  try {
    raw = readFileSync(abs, "utf8");
  } catch {
    return null;
  }
  try {
    const data = JSON.parse(raw) as FleetGradedAssessmentsExport;
    if (!data || !Array.isArray(data.assessments)) return null;
    if (typeof data.fetchLimit === "undefined") {
      data.fetchLimit = null;
    }
    if (typeof data.withDetails === "undefined") {
      data.withDetails = data.assessments.some((r) => typeof r.detail !== "undefined");
    }
    for (const row of data.assessments) {
      if (row.detail) {
        row.detail = sanitizeFleetGradedAssessmentDetail(row.detail) ?? row.detail;
      }
    }
    return data;
  } catch {
    return null;
  }
}
