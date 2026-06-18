import JSZip from "jszip";
import { chromium } from "playwright";
import { NextResponse } from "next/server";
import { buildMentorshipPodReportData } from "@/lib/mentorship-pod-report";
import { buildMentorshipPodReportPdfHtml } from "@/lib/mentorship-pod-report-pdf";
import {
  loadAllMentorshipMemberUserKeys,
  loadMentorshipNameByUserId,
} from "@/lib/mentorship-fleet-display-names";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
}

function fileSafeName(value: string): string {
  const cleaned = value
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return cleaned || "Unknown Pod";
}

async function renderPdfFromHtml(html: string): Promise<Buffer> {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: "networkidle" });
    const pdf = await page.pdf({
      format: "A4",
      printBackground: true,
      preferCSSPageSize: true,
      margin: { top: "10mm", right: "10mm", bottom: "10mm", left: "10mm" },
    });
    return pdf;
  } finally {
    await browser.close();
  }
}

export async function GET() {
  try {
    const pods = await prisma.mentorshipPod.findMany({
      orderBy: { updatedAt: "desc" },
      select: { id: true, name: true },
    });

    if (pods.length === 0) {
      return NextResponse.json(
        { error: "No mentorship pods found." },
        { status: 404 },
      );
    }

    const memberKeys = await loadAllMentorshipMemberUserKeys(prisma);
    const nameByUserId = await loadMentorshipNameByUserId(prisma, {
      userKeys: memberKeys,
    });

    const reports = await Promise.all(
      pods.map(async (pod) => {
        const report = await buildMentorshipPodReportData(
          prisma,
          pod.id,
          nameByUserId,
        );
        return { pod, report };
      }),
    );

    const zip = new JSZip();
    const createdAtIso = new Date().toISOString();
    const renderedPods: Array<{ id: string; name: string; file: string }> = [];

    for (const { pod, report } of reports) {
      if (!report) continue;
      const html = buildMentorshipPodReportPdfHtml({ data: report });
      const pdf = await renderPdfFromHtml(html);
      const podLabel = fileSafeName(pod.name);
      const dateLabel = createdAtIso.slice(0, 10);
      const file = `pod-summaries/Weekly Pod Summary - ${podLabel} - ${dateLabel}.pdf`;
      zip.file(file, pdf);
      renderedPods.push({ id: pod.id, name: pod.name, file });
    }

    zip.file(
      "pod-summaries/manifest.json",
      JSON.stringify(
        {
          generatedAtIso: createdAtIso,
          podCount: renderedPods.length,
          format: "pdf",
          pods: renderedPods,
        },
        null,
        2,
      ),
    );

    const archive = await zip.generateAsync({ type: "uint8array" });
    const filename = `mentorship-pod-summaries-${createdAtIso.slice(0, 10)}.zip`;

    return new NextResponse(Buffer.from(archive), {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${filename}"`,
        "cache-control": "no-store",
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to build pod summaries zip.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
