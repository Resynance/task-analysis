import { describe, expect, it } from "vitest";

import {
  decodeFleetHtmlAttributeText,
  extractFleetGradedAssessmentsListHtmlFromHarJson,
  extractSubmittedPromptFromListRowHtml,
  mergeFleetGradedAssessmentListIntoExport,
  extractFleetAssessmentIdFromSavedDomHtml,
  parseFleetGradedAssessmentDetailHtml,
  parseFleetGradedAssessmentSavedDomHtml,
  parseFleetGradedAssessmentsListHtml,
  sanitizeFleetGradedAssessmentDetail,
} from "@/lib/fleet-graded-assessments";

const SNIPPET = `<table><tbody>
<tr class="border-b"><td class="py-3 pr-4"><div class="font-medium">Stacy Bennett</div><div class="text-xs text-muted-foreground">bennett.stacya@gmail.com</div></td><td class="py-3 pr-4">Generalist Tryouts</td><td class="py-3 pr-4 tabular-nums">40 / 52</td><td class="py-3 pr-4 text-muted-foreground"><time dateTime="2026-04-25T01:23:10.493+00:00">Apr 25</time></td><td class="py-3 text-right"><a class="inline-flex rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted" href="/work/assessments/grade/fc02c3e2-74a5-4595-8a5e-67e74978a365">Grade</a></td></tr>
</tbody></table>`;

const SNIPPET_WITH_PROMPT = `<tr class="border-b align-top"><td class="py-3 pr-4"><div class="font-medium">Kenji Rohn</div><div class="text-xs text-muted-foreground">kenji.rohn@gmail.com</div></td><td class="py-3 pr-4">Generalist Tryouts</td><td class="w-[34rem] py-3 pr-4"><div title="Book me a ticket&amp;#x27;s fine." class="bg-muted/30 max-w-[34rem] rounded-md border px-2.5 py-2 text-xs leading-5 text-foreground"><p class="line-clamp-4 break-words">Book me a ticket&amp;#x27;s fine.</p></div></td><td class="py-3 pr-4 tabular-nums">37 / 52</td><td class="py-3 pr-4 text-muted-foreground"><time dateTime="2026-04-24T21:23:32.075+00:00">Apr 24</time></td><td class="py-3 text-right"><a class="inline-flex rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted" href="/work/assessments/grade/fc02c3e2-74a5-4595-8a5e-67e74978a365">Grade</a></td></tr>`;

describe("extractSubmittedPromptFromListRowHtml", () => {
  it("reads title before class (Fleet list markup)", () => {
    const inner = `<div title="Hello &amp; world" class="bg-muted/30 x">`;
    expect(extractSubmittedPromptFromListRowHtml(inner)).toBe("Hello & world");
  });

  it("reads title after class when attribute order is reversed", () => {
    const inner = `<div class="bg-muted/30 rounded" title="Second order">`;
    expect(extractSubmittedPromptFromListRowHtml(inner)).toBe("Second order");
  });
});

describe("parseFleetGradedAssessmentsListHtml", () => {
  it("parses a list row with score and assessment id", () => {
    const rows = parseFleetGradedAssessmentsListHtml(SNIPPET);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      assessmentId: "fc02c3e2-74a5-4595-8a5e-67e74978a365",
      writerName: "Stacy Bennett",
      writerEmail: "bennett.stacya@gmail.com",
      cohortLabel: "Generalist Tryouts",
      scoreNumerator: 40,
      scoreDenominator: 52,
      gradedAtIso: "2026-04-25T01:23:10.493+00:00",
      gradePath: "/work/assessments/grade/fc02c3e2-74a5-4595-8a5e-67e74978a365",
      submittedPrompt: null,
    });
  });

  it("parses border-b align-top rows with submittedPrompt from title", () => {
    const rows = parseFleetGradedAssessmentsListHtml(SNIPPET_WITH_PROMPT);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.writerName).toBe("Kenji Rohn");
    expect(rows[0]?.submittedPrompt).toContain("ticket");
    expect(rows[0]?.submittedPrompt).toContain("'");
  });
});

describe("decodeFleetHtmlAttributeText", () => {
  it("decodes entities used in Fleet title attributes", () => {
    expect(decodeFleetHtmlAttributeText("a&amp;b&#x27;c")).toBe("a&b'c");
  });
});

describe("extractFleetGradedAssessmentsListHtmlFromHarJson", () => {
  it("returns the largest HTML document for the grade list path", () => {
    const har = {
      log: {
        entries: [
          {
            _resourceType: "document",
            request: { url: "https://www.fleetai.com/work/assessments/grade" },
            response: { content: { mimeType: "text/html", text: "<html>short</html>" } },
          },
          {
            _resourceType: "document",
            request: { url: "https://www.fleetai.com/work/assessments/grade" },
            response: {
              content: {
                mimeType: "text/html",
                text: "<html>much longer grading body</html>",
              },
            },
          },
        ],
      },
    };
    expect(extractFleetGradedAssessmentsListHtmlFromHarJson(har)).toBe(
      "<html>much longer grading body</html>",
    );
  });
});

describe("mergeFleetGradedAssessmentListIntoExport", () => {
  it("keeps detail from existing row when merging by assessment id", () => {
    const merged = mergeFleetGradedAssessmentListIntoExport(
      {
        exportedAt: "old",
        sourceUrl: "https://www.fleetai.com/work/assessments/grade/",
        baseUrl: "https://www.fleetai.com",
        rowCount: 1,
        emailFilter: [],
        fetchLimit: null,
        withDetails: true,
        assessments: [
          {
            assessmentId: "fc02c3e2-74a5-4595-8a5e-67e74978a365",
            writerName: "Old",
            writerEmail: "x@y.com",
            cohortLabel: "C",
            scoreNumerator: 1,
            scoreDenominator: 52,
            gradedAtIso: null,
            gradePath: "/work/assessments/grade/fc02c3e2-74a5-4595-8a5e-67e74978a365",
            detail: { criteria: [{ title: "Q1", earned: 1, possible: 2, response: "a", feedback: null }] },
          },
        ],
      },
      [
        {
          assessmentId: "fc02c3e2-74a5-4595-8a5e-67e74978a365",
          writerName: "Kenji Rohn",
          writerEmail: "kenji.rohn@gmail.com",
          cohortLabel: "Generalist Tryouts",
          submittedPrompt: "Do the thing",
          scoreNumerator: 37,
          scoreDenominator: 52,
          gradedAtIso: "2026-04-24T21:23:32.075+00:00",
          gradePath: "/work/assessments/grade/fc02c3e2-74a5-4595-8a5e-67e74978a365",
        },
      ],
    );
    expect(merged.assessments).toHaveLength(1);
    expect(merged.assessments[0]?.writerName).toBe("Kenji Rohn");
    expect(merged.assessments[0]?.submittedPrompt).toBe("Do the thing");
    expect(merged.assessments[0]?.detail?.criteria).toHaveLength(1);
  });
});

describe("parseFleetGradedAssessmentDetailHtml", () => {
  it("detects Fleet login redirects", () => {
    const html = `stuff 17:NEXT_REDIRECT;replace;/login;307; trailing`;
    const d = parseFleetGradedAssessmentDetailHtml(html);
    expect(d.criteria).toHaveLength(0);
    expect(d.parseNote).toMatch(/session cookie/i);
  });

  it("parses SSR-style rubric blocks", () => {
    const html = `
<div class="rounded border"><div class="font-medium text-sm">Citation quality</div>
<div class="mt-2 whitespace-pre-wrap text-sm">The writer cites sources correctly in two places.</div>
<span class="ml-auto tabular-nums text-sm">4 / 5</span></div>`;
    const d = parseFleetGradedAssessmentDetailHtml(html);
    expect(d.criteria).toHaveLength(1);
    expect(d.criteria[0]?.title).toBe("Citation quality");
    expect(d.criteria[0]?.response).toContain("cites sources");
    expect(d.criteria[0]?.earned).toBe(4);
    expect(d.criteria[0]?.possible).toBe(5);
  });

  it("parses rubric-ish flight children + scores", () => {
    const q = String.raw`\"`;
    const inner = [
      `x ${q}children${q}:${q}Rubric criterion short title phrase here${q} y `,
      `${q}children${q}:${q}`,
      `This is the sufficiently long submission body describing the graded response in detail.${q}`,
      ` z ${q}children${q}:${q}3 / 5${q}`,
    ].join("");
    const html = `<script>self.__next_f.push([1,"${inner}"])</script>`;
    const d = parseFleetGradedAssessmentDetailHtml(html);
    expect(d.criteria.length).toBeGreaterThanOrEqual(1);
    const c = d.criteria[d.criteria.length - 1]!;
    expect(c.title).toContain("criterion");
    expect(c.response).toContain("sufficiently long");
    expect(c.earned).toBe(3);
    expect(c.possible).toBe(5);
  });

  it("ignores Next.js notFound flight placeholders (no spurious rubric + score)", () => {
    const q = String.raw`\"`;
    const inner = [
      `x ${q}children${q}:${q}404: This page could not be found.${q} `,
      `${q}children${q}:${q}This page could not be found.${q} `,
      ` z ${q}children${q}:${q}41 / 52${q}`,
    ].join("");
    const html =
      `noise 404: This page could not be found <script>self.__next_f.push([1,"${inner}"])</script>`;
    const d = parseFleetGradedAssessmentDetailHtml(html);
    expect(d.criteria).toHaveLength(0);
    expect(d.parseNote).toMatch(/not-found|ingest-grade-dom|merge-export/i);
  });
});

describe("parseFleetGradedAssessmentSavedDomHtml", () => {
  it("extracts assessment UUID from grade path", () => {
    const html = `<a href="/work/assessments/grade/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee">x</a>`;
    expect(extractFleetAssessmentIdFromSavedDomHtml(html)).toBe("aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee");
  });

  it("parses a simple graded section with header score + MCQ", () => {
    const html = `<html><body><section id="grading-q-a1b2c3d4-e5f6-7890-abcd-ef1234567890">
<div class="flex items-baseline justify-between gap-2">
<span class="text-sm font-medium">Question 3 <span>(4 pts)</span></span>
<div class="text-sm font-mono tabular-nums text-muted-foreground">3 / 4</div></div>
<div class="whitespace-pre-wrap rounded-md border bg-neutral-50 px-3 py-2">Stem line one</div>
<div class="rounded-md border text-sm"><div class="flex items-start gap-2 px-3 py-1.5 bg-blue-50 dark:bg-blue-950/20">
<span class="text-xs text-muted-foreground">Selected ✓</span><span>Picked answer</span></div></div>
</section></body></html>`;
    const d = parseFleetGradedAssessmentSavedDomHtml(html);
    expect(d.criteria).toHaveLength(1);
    expect(d.criteria[0]?.earned).toBe(3);
    expect(d.criteria[0]?.possible).toBe(4);
    expect(d.criteria[0]?.title).toContain("Question 3");
    expect(d.criteria[0]?.response).toContain("Stem line one");
    expect(d.criteria[0]?.response).toContain("Picked answer");
  });

  it("parses LLM sub-rows + summary feedback", () => {
    const html = `<section id="grading-q-b2c3d4e5-f6a7-8901-bcde-f12345678901">
<div class="text-sm font-medium">Question 10 <span>(16 pts)</span></div>
<div class="whitespace-pre-wrap rounded-md border bg-neutral-50 px-3 py-2">Rewrite the prompt.</div>
<div class="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm">
<div class="mb-1 text-xs font-medium uppercase tracking-wide">Rubric</div>
<div class="whitespace-pre-wrap">Grade 0-16.</div></div>
<div><div class="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">Applicant's answer</div>
<div class="whitespace-pre-wrap rounded-md border px-3 py-2 text-sm">Applicant body here.</div></div>
<div class="rounded-md border bg-card text-xs"><div class="flex items-center justify-between gap-2 px-3 py-2 border-b bg-muted/40"><span class="font-medium text-foreground/80">LLM grade (editable below)</span>
<span class="font-mono font-medium" style="color:rgb(197,85,24)">2 / 16</span></div>
<div class="divide-y divide-border">
<div class="px-3 py-2"><div class="flex items-center justify-between gap-4">
<span class="font-medium truncate">Sub A</span>
<span class="font-mono shrink-0 font-medium">1 / 8</span></div></div>
<div class="px-3 py-2"><div class="flex items-center justify-between gap-4">
<span class="font-medium truncate">Sub B</span>
<span class="font-mono shrink-0 font-medium">1 / 8</span></div></div>
</div></div>
<div class="mb-1 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">Summary</div>Overall comment text.<div class="flex items-center justify-between border-t"></section>`;
    const d = parseFleetGradedAssessmentSavedDomHtml(html);
    expect(d.criteria.length).toBeGreaterThanOrEqual(2);
    const a = d.criteria.find((c) => c.title.includes("Sub A"));
    const b = d.criteria.find((c) => c.title.includes("Sub B"));
    expect(a?.earned).toBe(1);
    expect(a?.possible).toBe(8);
    expect(a?.response).toContain("Applicant body");
    expect(b?.feedback).toMatch(/Overall comment/);
  });
});

describe("sanitizeFleetGradedAssessmentDetail", () => {
  it("strips bogus 404 criteria from stored JSON", () => {
    const cleared = sanitizeFleetGradedAssessmentDetail({
      criteria: [
        {
          title: "404: This page could not be found.",
          response: "This page could not be found.",
          earned: 41,
          possible: 52,
          feedback: null,
        },
      ],
    });
    expect(cleared?.criteria).toHaveLength(0);
    expect(cleared?.parseNote).toMatch(/not-found|re-fetch/i);
  });
});
