import { buildPromptSimilarityProjectReportHtml } from "@/lib/prompt-similarity-check-pdf";
import { loadPromptSimilarityProjectReport } from "@/lib/prompt-similarity-check";
import { prisma } from "@/lib/prisma";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

export const dynamic = "force-dynamic";

function searchParamsToRecord(url: URL): Record<string, string> {
  const out: Record<string, string> = {};
  url.searchParams.forEach((value, key) => {
    out[key] = value;
  });
  return out;
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const params = searchParamsToRecord(url);
  const report = await loadPromptSimilarityProjectReport(
    prisma,
    params,
    loadUserLookupProfiles(),
  );

  if (!report) {
    return new Response("Choose a project query parameter (e.g. ?project=tryouts).", {
      status: 400,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }

  const slug =
    typeof report.projectFilter === "string"
      ? report.projectFilter
      : report.projectLabel.replace(/\s+/g, "-").toLowerCase();
  const docTitle = `similarity-${slug}-${report.generatedAtIso.slice(0, 10)}`;
  let html = buildPromptSimilarityProjectReportHtml(report, docTitle);

  const autoprint =
    params.autoprint === "1" ||
    params.autoprint === "true" ||
    params.autoprint === "yes";
  if (autoprint) {
    html = html.replace(
      "</body>",
      `<script>
window.addEventListener("load", function () {
  setTimeout(function () { window.print(); }, 350);
});
</script></body>`,
    );
  }

  return new Response(html, {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
