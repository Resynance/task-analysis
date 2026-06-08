import { NextResponse } from "next/server";
import { z } from "zod";
import {
  resolveOffboardingPangramWriterAuthenticityPdfReportForExport,
} from "@/lib/offboarding-review-authenticity-pdf-export";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  userId: z.string().trim().min(1),
  email: z.string().trim().email().nullable().optional(),
  relevantTaskIds: z.array(z.string().trim().min(1)).optional(),
});

async function loadPangramWriterAuthenticityPdfReport(input: {
  userId: string;
  email: string | null;
  relevantTaskIds?: string[];
}) {
  const report = await resolveOffboardingPangramWriterAuthenticityPdfReportForExport(
    prisma,
    {
      userId: input.userId,
      email: input.email,
      relevantTaskIds: input.relevantTaskIds,
    },
  );
  if (!report) {
    return NextResponse.json(
      {
        error:
          "No Pangram writer authenticity report found for this user. Run the Pangram report first.",
      },
      { status: 404 },
    );
  }
  return report;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const parsed = requestSchema.safeParse({
      userId: searchParams.get("userId"),
      email: searchParams.get("email"),
    });
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid query.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const result = await loadPangramWriterAuthenticityPdfReport({
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
      relevantTaskIds: parsed.data.relevantTaskIds,
    });

    if (result instanceof NextResponse) return result;
    return NextResponse.json({ report: result });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load Pangram writer authenticity PDF report";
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

    const result = await loadPangramWriterAuthenticityPdfReport({
      userId: parsed.data.userId,
      email: parsed.data.email ?? null,
      relevantTaskIds: parsed.data.relevantTaskIds,
    });

    if (result instanceof NextResponse) return result;
    return NextResponse.json({ report: result });
  } catch (error) {
    const message =
      error instanceof Error
        ? error.message
        : "Failed to load Pangram writer authenticity PDF report";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
