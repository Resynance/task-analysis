import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createManualOpenclawIssue,
  updateManualOpenclawIssue,
} from "@/lib/openclaw-issue-tracker-manual";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const issueStatusSchema = z.enum([
  "open",
  "in_progress",
  "resolved",
  "wont_fix",
  "duplicate",
]);

const createSchema = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().min(1).max(2000),
  status: issueStatusSchema,
  notes: z.string().trim().max(1000).nullable().optional(),
  reportedBy: z.string().trim().max(120).nullable().optional(),
  id: z.string().trim().min(1).max(80).optional(),
});

const updateSchema = z.object({
  id: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().min(1).max(2000).optional(),
  status: issueStatusSchema.optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  reportedBy: z.string().trim().max(120).nullable().optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Invalid request body";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  try {
    const saved = await createManualOpenclawIssue(prisma, parsed.data);
    return NextResponse.json({
      ok: true,
      runId: saved.id,
      createdAt: saved.createdAt.toISOString(),
      report: saved.report,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to add issue.";
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    const msg = parsed.error.issues[0]?.message ?? "Invalid request body";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  if (
    !parsed.data.title &&
    !parsed.data.description &&
    !parsed.data.status &&
    parsed.data.notes === undefined &&
    parsed.data.reportedBy === undefined
  ) {
    return NextResponse.json({ error: "No fields to update." }, { status: 400 });
  }

  try {
    const saved = await updateManualOpenclawIssue(prisma, parsed.data);
    return NextResponse.json({
      ok: true,
      runId: saved.id,
      createdAt: saved.createdAt.toISOString(),
      report: saved.report,
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Failed to update issue.";
    const status = msg.startsWith("Issue not found") ? 404 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
