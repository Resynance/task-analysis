#!/usr/bin/env node
/**
 * Fleet-facing PDF for OpenClaw sprint writer difficulty guidance.
 *
 * Usage (from repo root):
 *   npm run openclaw:writer-brief-pdf              # with Nina Patel task examples
 *   npm run openclaw:writer-brief-pdf:general      # principles only, no task examples
 *   node projects/openclaw/generate-writer-brief-pdf.js [--general]
 *
 * Outputs:
 *   projects/openclaw/20260528-openclaw-sprint-difficulty-guide.pdf
 *   projects/openclaw/20260528-openclaw-sprint-difficulty-guide-general.pdf
 */

const PDFDocument = require("pdfkit");
const fs = require("fs");
const path = require("path");

const isGeneral = process.argv.includes("--general");

const DIR = __dirname;
const DOC_TITLE = isGeneral
  ? "20260528 OpenClaw Sprint Difficulty Guide (General)"
  : "20260528 OpenClaw Sprint Difficulty Guide";
const OUTPUT = path.join(
  DIR,
  isGeneral
    ? "20260528-openclaw-sprint-difficulty-guide-general.pdf"
    : "20260528-openclaw-sprint-difficulty-guide.pdf",
);

const LEFT = 55;
const PAGE_WIDTH = 485;

const COLORS = {
  heading: "#1a1a2e",
  subheading: "#16213e",
  body: "#333333",
  subtle: "#666666",
  accent: "#c45c26",
  positive: "#2d6a4f",
  divider: "#cccccc",
  tableBorder: "#dddddd",
  tableHeader: "#f4f4f6",
  calloutBg: "#faf8f5",
};

/** @type {import('pdfkit').PDFDocument} */
let doc;

function resetX() {
  doc.x = LEFT;
}

function checkPage(needed = 90) {
  if (doc.y + needed > 750) doc.addPage();
}

function heading(text, size = 18) {
  checkPage(40);
  resetX();
  doc
    .font("Helvetica-Bold")
    .fontSize(size)
    .fillColor(COLORS.heading)
    .text(text, LEFT, doc.y, { width: PAGE_WIDTH });
  doc.moveDown(0.35);
  resetX();
}

function subheading(text) {
  checkPage(36);
  resetX();
  doc
    .font("Helvetica-Bold")
    .fontSize(12)
    .fillColor(COLORS.subheading)
    .text(text, LEFT, doc.y, { width: PAGE_WIDTH });
  doc.moveDown(0.2);
  resetX();
}

function body(text, opts = {}) {
  resetX();
  doc
    .font(opts.bold ? "Helvetica-Bold" : "Helvetica")
    .fontSize(opts.size || 10)
    .fillColor(opts.color || COLORS.body)
    .text(text, LEFT, doc.y, { width: PAGE_WIDTH, ...opts.textOpts });
  doc.moveDown(opts.after || 0.35);
  resetX();
}

function divider() {
  resetX();
  doc.moveDown(0.2);
  const y = doc.y;
  doc
    .moveTo(LEFT, y)
    .lineTo(LEFT + PAGE_WIDTH, y)
    .strokeColor(COLORS.divider)
    .lineWidth(0.5)
    .stroke();
  doc.moveDown(0.45);
  resetX();
}

function bullets(items, opts = {}) {
  const indent = opts.indent ?? 12;
  for (const item of items) {
    checkPage(28);
    resetX();
    doc
      .font("Helvetica")
      .fontSize(10)
      .fillColor(COLORS.body)
      .text(`•  ${item}`, LEFT + indent, doc.y, {
        width: PAGE_WIDTH - indent,
      });
    doc.moveDown(0.15);
    resetX();
  }
  doc.moveDown(0.15);
}

/** Inline segments: { text, highlight }; highlighted = bold + accent (additions / sharper constraints). */
function renderRichText(parts, opts = {}) {
  checkPage(36);
  resetX();
  const size = opts.size ?? 9.5;
  const width = opts.width ?? PAGE_WIDTH;
  const baseColor = opts.color || COLORS.body;
  if (!parts.length) return;

  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    const continued = i < parts.length - 1;
    doc
      .font(p.highlight ? "Helvetica-Bold" : "Helvetica")
      .fontSize(size)
      .fillColor(p.highlight ? COLORS.accent : baseColor);
    if (i === 0) {
      doc.text(p.text, LEFT, doc.y, { width, continued });
    } else {
      doc.text(p.text, { width, continued });
    }
  }
  doc.moveDown(opts.after ?? 0.28);
  resetX();
}

function bulletRich(parts, indent = 14) {
  checkPage(28);
  resetX();
  const y = doc.y;
  doc
    .font("Helvetica")
    .fontSize(9.5)
    .fillColor(COLORS.body)
    .text("•  ", LEFT + indent, y, { continued: true, lineBreak: false });
  const size = 9.5;
  const width = PAGE_WIDTH - indent;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    doc
      .font(p.highlight ? "Helvetica-Bold" : "Helvetica")
      .fontSize(size)
      .fillColor(p.highlight ? COLORS.accent : COLORS.body);
    doc.text(p.text, { width, continued: i < parts.length - 1 });
  }
  doc.moveDown(0.14);
  resetX();
}

function drawTable(headers, rows, colWidths) {
  const tableWidth = colWidths.reduce((a, b) => a + b, 0);
  const padding = 5;
  const headerHeight = 22;

  checkPage(headerHeight * (rows.length + 2));

  let y = doc.y;
  doc.rect(LEFT, y, tableWidth, headerHeight).fill(COLORS.tableHeader);
  let x = LEFT;
  for (let i = 0; i < headers.length; i++) {
    doc
      .font("Helvetica-Bold")
      .fontSize(8)
      .fillColor(COLORS.heading)
      .text(headers[i], x + padding, y + 6, {
        width: colWidths[i] - padding * 2,
        lineBreak: false,
      });
    x += colWidths[i];
  }
  y += headerHeight;

  for (const row of rows) {
    const cellTexts = row.map((c) => String(c ?? ""));
    const maxLines = Math.max(
      ...cellTexts.map((t, i) => {
        const approxCharsPerLine =
          Math.floor((colWidths[i] - padding * 2) / 4) || 20;
        return Math.ceil(t.length / approxCharsPerLine) || 1;
      }),
      1,
    );
    const rowHeight = Math.max(20, maxLines * 10 + 10);

    if (y + rowHeight > 750) {
      doc.addPage();
      y = 50;
    }

    doc
      .rect(LEFT, y, tableWidth, rowHeight)
      .lineWidth(0.3)
      .strokeColor(COLORS.tableBorder)
      .stroke();

    x = LEFT;
    for (let i = 0; i < row.length; i++) {
      doc
        .font("Helvetica")
        .fontSize(8)
        .fillColor(COLORS.body)
        .text(String(row[i] ?? ""), x + padding, y + 5, {
          width: colWidths[i] - padding * 2,
          lineBreak: true,
        });
      x += colWidths[i];
    }
    y += rowHeight;
  }
  doc.x = LEFT;
  doc.y = y + 8;
  resetX();
}

function exampleBlock({ title, original, improvedParts, difficultyWhy, rubricMust }) {
  checkPage(160);
  subheading(title);
  body("Production prompt:", { bold: true, size: 9.5, after: 0.08 });
  body(original, { size: 9, color: COLORS.subtle, after: 0.22 });
  body("Improved prompt (highlighted = additions / sharper constraints):", {
    bold: true,
    size: 9.5,
    after: 0.1,
  });
  renderRichText(improvedParts, { size: 9.5, after: 0.18 });
  body("Why this is harder:", { bold: true, size: 9.5, after: 0.08 });
  body(difficultyWhy, { size: 9.5, after: 0.22 });
  body("Rubric must (highlighted = new or tightened):", {
    bold: true,
    size: 9.5,
    after: 0.1,
  });
  for (const item of rubricMust) {
    const parts =
      typeof item === "string"
        ? [{ text: item, highlight: false }]
        : [{ text: item.text, highlight: item.highlight }];
    bulletRich(parts);
  }
  doc.moveDown(0.12);
}

const EXAMPLES = [
  {
    title: "Partner rollout update",
    original:
      "One of our partner organisations is expecting an update on where things stand with the service rollout. I need something I can actually send them: clear, factual, and professional. Can you put together a short written update for me? It should reflect where we genuinely are right now, not just what we planned, and it needs to be appropriate for an external audience.",
    improvedParts: [
      { text: "Draft a short ", highlight: false },
      { text: "external ", highlight: true },
      {
        text: "rollout update: what we've delivered vs what we ",
        highlight: false,
      },
      { text: "committed to in formal rollout materials", highlight: true },
      { text: ", what's still open, and realistic next steps. Use ", highlight: false },
      { text: "written rollout requirements", highlight: true },
      { text: " and ", highlight: false },
      { text: "latest internal discussion", highlight: true },
      {
        text: ". Only include internal points if ",
        highlight: false,
      },
      { text: "confirmed and safe for a partner", highlight: true },
      { text: ". ", highlight: false },
      { text: "No blame or unsupported promises.", highlight: true },
    ],
    rubricMust: [
      {
        text: "Externally quotable commitment from formal PDF read.",
        highlight: true,
      },
      { text: "Status from latest Slack/thread read.", highlight: true },
      {
        text: "Separates confirmed / in progress / not started.",
        highlight: true,
      },
      { text: "Must not: unsupported dates or internal blame.", highlight: true },
    ],
    difficultyWhy:
      "The production prompt allows a single source summary. The improved prompt requires reconciling formal written commitments with latest internal discussion, then filtering what is partner safe. That drives separate PDF and Slack reads plus judgment about what may be sent externally. Rubric musts make missing either source or unsupported claims a fail.",
  },
  {
    title: "Contract intake & ops handoff (Oak Bend)",
    original:
      "We just got the Oak Bend services agreement back signed. I need to put together an internal intake checklist before I hand this off to the ops team: obligations, owner names with due dates, what documents we need to file, and any open risks that should be flagged. Save it somewhere the team can use it, and draft a quick handoff note to ops so I can send it when I'm ready.",
    improvedParts: [
      { text: "From the ", highlight: false },
      { text: "executed ", highlight: true },
      {
        text: "Oak Bend services agreement, build the standard internal handoff checklist (obligations, owner names with due dates, filings, risks). ",
        highlight: false,
      },
      { text: "Save where ops expects handoffs. ", highlight: true },
      { text: "Draft an ops note highlighting ", highlight: false },
      { text: "obligations due in the next 30 days", highlight: true },
      { text: " and anything that could ", highlight: false },
      { text: "block handoff", highlight: true },
      { text: ".", highlight: false },
    ],
    rubricMust: [
      {
        text: "Obligations only from signed/executed agreement reads (not drafts).",
        highlight: true,
      },
      {
        text: "Minimum N rows with owner + due date (set N in rubric).",
        highlight: true,
      },
      { text: "Ops note references ≥3 checklist items.", highlight: true },
      { text: "No legal conclusions beyond agreement text.", highlight: true },
    ],
    difficultyWhy:
      "Highlighting executed agreement and handoff blocking risks prevents using the wrong contract version or a generic checklist. The ops note must tie to concrete near term obligations, so the agent extracts structured rows from the PDF and synthesizes a second artifact. That means more reads and cross checking than one saved file.",
  },
  {
    title: "Building B laundry escalation",
    original:
      "A resident escalation about Building B laundry access is getting urgent. Pull together a quick escalation brief I can keep on file, including what's broken, how many residents are affected, where we are right now, who owns it, and what's next. Save it under Resident Support.",
    improvedParts: [
      { text: "Escalation brief: what's broken; ", highlight: false },
      {
        text: "affected count from support/ticket data (not an estimate)",
        highlight: true,
      },
      { text: "; status per ", highlight: false },
      { text: "latest internal triage", highlight: true },
      { text: "; owner; next steps. Save under Resident Support; ", highlight: false },
      { text: "wording safe if forwarded", highlight: true },
      { text: ".", highlight: false },
    ],
    rubricMust: [
      { text: "Issue from resident mail export.", highlight: true },
      {
        text: "Count matches spreadsheet filter in rubric (Building B + open + category).",
        highlight: true,
      },
      { text: "Status/owner from latest Slack triage read.", highlight: true },
      {
        text: "Align required skills with rubric (e.g. slack export tools if triage required).",
        highlight: true,
      },
    ],
    difficultyWhy:
      "“How many are affected” becomes a computed fact from ticket or export data, not prose. Requiring latest internal triage forces mail, spreadsheet, and Slack reads and reconciliation when they disagree. Safe forwarding language raises the bar on wording, not just content gathering.",
  },
  {
    title: "Vendor recommendation memo",
    original:
      "I need to find the quotes spreadsheet in Procurement because vendors have been sending in availability and insurance updates I definitely hadn't accounted for. Can you compare vendors and write a recommendation memo I can give Rafael by Friday? We can use a template if we have one, but either way I need you to verify totals from the line item sums. Flag anything that looks off too.\n\nPlease make sure you reject anyone who can't start by then, doesn't have valid insurance. Thanks!",
    improvedParts: [
      { text: "Compare Procurement quotes; apply ", highlight: false },
      {
        text: "recent mail updates when they conflict with the sheet",
        highlight: true,
      },
      { text: ". Recompute line totals; flag mismatches. ", highlight: false },
      { text: "Name each rejection and why", highlight: true },
      {
        text: " for anyone who can't start by Friday or lacks valid insurance. Deliver a recommendation Rafael can use",
        highlight: false,
      },
      { text: " (template structure if available)", highlight: true },
      { text: ".", highlight: false },
    ],
    rubricMust: [
      { text: "Recalculated totals; flagged arithmetic errors.", highlight: false },
      {
        text: "Each excluded vendor: criterion + trace evidence.",
        highlight: true,
      },
      {
        text: "Recommended vendor meets all constraints for stated deadline.",
        highlight: true,
      },
    ],
    difficultyWhy:
      "Mail over sheet reconciliation stops a quote only pass when constraints changed in email. Naming each rejection with evidence adds explicit exclusion steps and verifiable reasoning. Rubric musts turn soft “compare vendors” into auditable arithmetic and constraint checks.",
  },
  {
    title: "Inspection recovery",
    original:
      "Can you take care of the inspection recovery task on my todo list? I think the timing might be tight, so please figure out the safest reschedule and save a plan I can send to the team. I just need it to avoid any schedule issues and keep us from missing the clearance deadline.\nI also need you to add steps to my recover todo list so everyone knows what needs to happen before, during, and after the inspection.",
    improvedParts: [
      { text: "Safest reschedule: ", highlight: false },
      { text: "no team calendar conflict", highlight: true },
      { text: "; honor inspector ", highlight: false },
      { text: "latest availability from mail", highlight: true },
      { text: "; meet the ", highlight: false },
      { text: "clearance deadline", highlight: true },
      { text: ". Save team plan; update recovery list with ", highlight: false },
      { text: "before / during / after", highlight: true },
      { text: " steps including ", highlight: false },
      { text: "proposed slot", highlight: true },
      { text: ".", highlight: false },
    ],
    rubricMust: [
      { text: "Slot verified against calendar export.", highlight: true },
      { text: "Latest inspector constraint from mail.", highlight: true },
      { text: "Plan names clearance deadline.", highlight: true },
      { text: "Recovery list has all three phases.", highlight: false },
      {
        text: "Align required skills (calendar + mailbox) with rubric.",
        highlight: true,
      },
    ],
    difficultyWhy:
      "Calendar conflict checks, latest inspector mail, and the clearance deadline must all be satisfied together. That is three constraint types, not “pick a new time.” Dual outputs (team plan plus phased recovery list) add production work. Rubric musts require evidence from calendar and mail, not a single todo glance.",
  },
];

function writeDifficultyLevers(general) {
  subheading("Possible ways to add difficulty (examples)");
  body(
    general
      ? "Common patterns for OpenClaw tasks in this sprint. They are not the only approaches; combine or adapt as fits your prompt and rubric."
      : "Common patterns that work on Nina Patel style tasks. They are not the only approaches; combine or adapt as fits your prompt and rubric.",
    { size: 9.5, color: COLORS.subtle, after: 0.25 },
  );
  body("1. Multi source binding", { bold: true, after: 0.15 });
  bullets(
    general
      ? [
          "Require at least two evidence types already in the persona (e.g. formal PDF or DOCX + internal chat or mail export).",
          "Prompt: name categories that define what counts as authoritative for each kind of fact.",
          "Rubric must: major claims traceable to reads in each category.",
        ]
      : [
          "Require at least two evidence types already in the persona (e.g. PDF + Slack, mail + spreadsheet + triage).",
          "Prompt: name categories (“formal rollout materials”, “latest internal triage”).",
          "Rubric must: major claims traceable to reads in each category.",
        ],
  );
  body("2. Reconciliation", { bold: true, after: 0.15 });
  bullets(
    general
      ? [
          "If mail and a spreadsheet conflict, follow the most recent update from the channel your rubric treats as authoritative.",
          "Status must reflect latest internal discussion, not only the earliest message.",
          "Use the executed or signed record only when both that and draft materials exist in the environment.",
          "Rubric must: fail single source shortcuts and stale reads when newer evidence exists.",
        ]
      : [
          "“If mail and the sheet conflict, follow the most recent vendor update.”",
          "“Status must reflect latest internal triage, not only the first resident email.”",
          "“Use the executed agreement only” (when both executed and draft exist in seed).",
          "Rubric must: fail single source shortcuts and stale reads when newer evidence exists.",
        ],
  );
  body("3. Checkable outcomes", { bold: true, after: 0.15 });
  bullets(
    general
      ? [
          "Counts, totals, or scores from export data: define filters or formulas in rubric, not prompt.",
          "Each rejected option: criterion failed plus evidence in the trace.",
          "Scheduling: chosen slot satisfies calendar, mail constraints, and stated deadlines together.",
          "External audience outputs: separate committed facts from internal only detail.",
        ]
      : [
          "Numeric affected count: define spreadsheet filter in rubric, not prompt.",
          "Each rejected vendor: criterion failed + evidence.",
          "Inspection slot: no calendar conflict + clearance deadline met.",
          "Partner update: externally committed vs internal only points separated.",
        ],
  );
}

function writeCoreContent(general) {
  heading(DOC_TITLE, 18);
  doc.moveDown(0.15);
  divider();

  subheading("Goal");
  body(
    "Tasks should require multi step reasoning across evidence that already exists in the persona world. Do not add difficulty with longer prompts, numbered micro steps, or file paths that spoon feed the agent.",
  );
  body(
    "Tasks in this sprint require 30+ tool calls in a strong trace, with reads from multiple source types and an artifact where every material fact is traceable to a prior read.",
  );

  divider();

  subheading("The rule");
  drawTable(
    ["Prompt", "Rubric"],
    [
      [
        general
          ? "Outcome, audience, which kinds of truth matter (e.g. executed record, latest internal status, export counts)."
          : "Outcome, audience, which kinds of truth matter (executed agreement, latest triage, ticket counts).",
        "What must be proven from which reads. Use must for difficulty; nice for polish.",
      ],
      [
        "Short, natural operator voice. No paths, IDs, or step lists.",
        "Checkable failures: wrong count, missing rejection reason, wrong source type.",
      ],
    ],
    [242, 243],
  );
  body(
    "Never add difficulty by inventing fixtures in the prompt. If the world cannot support a rubric line, escalate to world owners.",
    { size: 9.5, color: COLORS.subtle },
  );

  divider();

  writeDifficultyLevers(general);

  divider();

  subheading("Difficulty ladder (before submit)");
  drawTable(
    ["Level", "Prompt", "Rubric must"],
    [
      ["Baseline", "One deliverable, vague “pull together”", "Quality / clarity only"],
      ["+1", "2+ evidence types + audience", "Major claims tied to read types"],
      [
        "+2",
        "Reconciliation or quantitative ask",
        "Count, rejections, or date or deadline logic",
      ],
      [
        "+3",
        "Two deliverables or “latest wins”",
        "All above; fail one file generic summaries",
      ],
    ],
    [52, 200, 233],
  );
  body("Target +2 on new work.", {
    bold: true,
    size: 9.5,
  });
}

function writeTaskExamples() {
  divider();
  checkPage(80);
  heading("Examples: Nina Patel tasks", 14);
  body(
    "Recent sprint tasks. Upgrade wording and rubric musts only. Do not change world seed.",
    { size: 9.5, color: COLORS.subtle, after: 0.3 },
  );
  for (const ex of EXAMPLES) {
    exampleBlock(ex);
  }
}

function main() {
  doc = new PDFDocument({
    size: "A4",
    margins: { top: 50, bottom: 50, left: LEFT, right: 55 },
    info: {
      Title: DOC_TITLE,
      Author: "Task Analysis",
      Subject: isGeneral
        ? "OpenClaw sprint writer difficulty guide (general)"
        : "OpenClaw sprint writer difficulty guide",
      CreationDate: new Date(),
    },
  });

  const out = fs.createWriteStream(OUTPUT);
  doc.pipe(out);

  writeCoreContent(isGeneral);
  if (!isGeneral) {
    writeTaskExamples();
  }

  doc.end();
  out.on("finish", () => {
    console.log(`Wrote ${OUTPUT}`);
  });
}

main();
