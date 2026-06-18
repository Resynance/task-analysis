import { readFile } from "node:fs/promises";
import { z } from "zod";
import {
  getCoreTeamReportsLatestZipPath,
  runCoreTeamApplicationsReportsBatch,
} from "@/lib/core-team-applications-reports-batch";
import type { CoreTeamReportsBatchProgressEvent } from "@/lib/core-team-applications-reports-batch-types";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 800;
export const dynamic = "force-dynamic";

const KEEPALIVE_MS = 12_000;

const bodySchema = z.object({
  userIds: z.array(z.string().trim().min(1)).optional(),
  refreshFleet: z.boolean().optional(),
  runSlackAnalysis: z.boolean().optional(),
  skipExisting: z.boolean().optional(),
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  if (url.searchParams.get("download") !== "1") {
    return Response.json(
      { error: "Use ?download=1 to download the latest batch zip." },
      { status: 400 },
    );
  }

  try {
    const zipPath = getCoreTeamReportsLatestZipPath();
    const archive = await readFile(zipPath);
    const dateLabel = new Date().toISOString().slice(0, 10);
    return new Response(Buffer.from(archive), {
      status: 200,
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="core-team-application-reports-${dateLabel}.zip"`,
        "cache-control": "no-store",
      },
    });
  } catch {
    return Response.json(
      { error: "No batch zip found. Run “Build all reports” first." },
      { status: 404 },
    );
  }
}

export async function POST(req: Request) {
  let body: z.infer<typeof bodySchema> = {};
  try {
    body = bodySchema.parse(await req.json());
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (body.runSlackAnalysis !== false) {
    try {
      const llmConfig = await resolveLlmConfig(prisma);
      assertLlmConfigured(llmConfig);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return Response.json({ error: message }, { status: 400 });
    }
  }

  let cookie: string;
  try {
    cookie = await resolveFleetCookieForRequest();
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return Response.json({ error: message }, { status });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (event: CoreTeamReportsBatchProgressEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      const keepalive = setInterval(() => {
        write({ type: "keepalive" });
      }, KEEPALIVE_MS);

      try {
        write({ type: "keepalive" });
        await new Promise<void>((resolve) => setImmediate(resolve));

        const result = await runCoreTeamApplicationsReportsBatch(prisma, {
          cookie,
          options: {
            userIds: body.userIds,
            refreshFleet: body.refreshFleet ?? true,
            runSlackAnalysis: body.runSlackAnalysis ?? true,
            skipExisting: body.skipExisting ?? true,
          },
          onEvent: write,
        });

        write({
          type: "complete",
          filename: result.filename,
          downloadUrl:
            "/api/special-projects/core-team-applications/reports-zip?download=1",
          reportCount: result.reportCount,
          generatedCount: result.generatedCount,
          skippedCount: result.skippedCount,
          failedCount: result.failedCount,
        });
      } catch (error) {
        write({
          type: "error",
          message: error instanceof Error ? error.message : String(error),
        });
      } finally {
        closed = true;
        clearInterval(keepalive);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "application/x-ndjson; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
