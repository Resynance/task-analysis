import { z } from "zod";
import { assertLlmConfigured, resolveLlmConfig } from "@/lib/llm-config";
import { prisma } from "@/lib/prisma";
import {
  runWeeklySlackSummary,
  saveWeeklySlackSummaryRun,
} from "@/lib/weekly-slack-summary-run";
import type { WeeklySlackSummaryStreamEvent } from "@/lib/weekly-slack-summary-stream";

export const runtime = "nodejs";
/** Archive + 6× LLM summaries can exceed 5 minutes (Slack rate limits). */
export const maxDuration = 800;
export const dynamic = "force-dynamic";

const KEEPALIVE_MS = 12_000;

const bodySchema = z.object({
  fetchFromSlack: z.boolean().optional(),
  additionalContext: z.string().max(8000).optional(),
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
      const write = (event: WeeklySlackSummaryStreamEvent) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
      };

      const keepalive = setInterval(() => {
        write({ type: "keepalive" });
      }, KEEPALIVE_MS);

      try {
        write({ type: "keepalive" });
        await new Promise<void>((resolve) => setImmediate(resolve));

        const report = await runWeeklySlackSummary(prisma, {
          fetchFromSlack: body.fetchFromSlack,
          additionalContext: body.additionalContext,
          onEvent: write,
        });
        const saved = await saveWeeklySlackSummaryRun(prisma, report);
        write({
          type: "complete",
          ok: true,
          id: saved.id,
          createdAt: saved.createdAt?.toISOString?.() ?? new Date().toISOString(),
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
