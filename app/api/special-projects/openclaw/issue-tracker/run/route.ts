import { z } from "zod";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";
import {
  runOpenclawIssueTracker,
  saveOpenclawIssueTrackerRun,
} from "@/lib/openclaw-issue-tracker-run";
import type { OpenclawIssueTrackerStreamEvent } from "@/lib/openclaw-issue-tracker-stream";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const maxDuration = 800;
export const dynamic = "force-dynamic";

const KEEPALIVE_MS = 12_000;

const bodySchema = z.object({
  fetchFromSlack: z.boolean().optional(),
  forceFullRefresh: z.boolean().optional(),
  includeChannelUsers: z.boolean().optional(),
});

export async function POST(req: Request) {
  let body: z.infer<typeof bodySchema> = {};
  try {
    const raw = await req.json();
    body = bodySchema.parse(raw);
  } catch {
    return Response.json({ error: "Invalid request body" }, { status: 400 });
  }

  try {
    const cfg = await resolveLlmConfig(prisma);
    assertLlmConfigured(cfg);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return Response.json({ error: message }, { status: 400 });
  }

  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const write = (event: OpenclawIssueTrackerStreamEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      const keepalive = setInterval(() => {
        write({ type: "keepalive" });
      }, KEEPALIVE_MS);

      try {
        write({ type: "keepalive" });
        await new Promise<void>((resolve) => setImmediate(resolve));

        const report = await runOpenclawIssueTracker(prisma, {
          fetchFromSlack: body.fetchFromSlack ?? true,
          forceFullRefresh: body.forceFullRefresh,
          includeChannelUsers: body.includeChannelUsers,
          onEvent: write,
        });
        const saved = await saveOpenclawIssueTrackerRun(prisma, report);
        write({
          type: "complete",
          ok: true,
          id: saved.id,
          createdAt: saved.createdAt.toISOString(),
          report,
        });
      } catch (err) {
        write({
          type: "error",
          message: err instanceof Error ? err.message : String(err),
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
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
