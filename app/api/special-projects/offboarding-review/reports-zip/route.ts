import { NextResponse } from "next/server";
import { z } from "zod";
import { buildOffboardingUserReportsZip } from "@/lib/offboarding-review-reports-zip";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const requestSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  displayName: z.string().trim().min(1).nullable().optional(),
  cookie: z.string().trim().optional(),
});

async function handleReportsZipRequest(input: z.infer<typeof requestSchema>) {
  const result = await buildOffboardingUserReportsZip(prisma, {
    userId: input.userId,
    email: input.email ?? null,
    displayName: input.displayName ?? null,
    cookie: input.cookie ?? null,
  });

  if ("error" in result) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return new NextResponse(Buffer.from(result.archive), {
    status: 200,
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="${result.filename}"`,
      "cache-control": "no-store",
      "x-report-count": String(result.included.length),
      "x-report-kinds": result.included.join(","),
    },
  });
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const parsed = requestSchema.safeParse({
      userId: searchParams.get("userId"),
      email: searchParams.get("email"),
      displayName: searchParams.get("displayName"),
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid query.", issues: parsed.error.issues },
        { status: 400 },
      );
    }
    return handleReportsZipRequest(parsed.data);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to build reports zip.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = requestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }
    return handleReportsZipRequest(parsed.data);
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to build reports zip.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
