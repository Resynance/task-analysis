import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveFleetCookieForRequest } from "@/lib/fleet-session-api";
import {
  lookupAndSaveOffboardingSlackThreadForUser,
  lookupAndSaveOffboardingSlackThreadsForUsers,
} from "@/lib/offboarding-review-slack-lookup";
import { promoteOffboardingStatusToThreadCreatedIfNeeded } from "@/lib/offboarding-review-user-statuses";
import { OFFBOARDING_REVIEW_WORKFLOW_STATUSES } from "@/lib/offboarding-review-workflow-status";
import { confirmPendingSeniorReviewFlagsForOffboardingThreadUsers } from "@/lib/senior-review-flags-confirm-offboarding-threads";

export const runtime = "nodejs";

const rosterSchema = z.enum(["task_writers", "qa_feedback"]).optional();

const userSchema = z
  .object({
    rowId: z.string().trim().min(1).optional(),
    workflowStatus: z.enum(OFFBOARDING_REVIEW_WORKFLOW_STATUSES).optional(),
    userId: z.string().trim().min(1).nullable().optional(),
    email: z.string().trim().email().nullable().optional(),
    matchedDisplayName: z.string().trim().nullable().optional(),
    csvName: z.string().trim().nullable().optional(),
    csvEmail: z.string().trim().email().nullable().optional(),
  })
  .refine(
    (data) =>
      Boolean(
        data.matchedDisplayName?.trim() ||
          data.csvName?.trim() ||
          data.csvEmail?.trim() ||
          data.email?.trim(),
      ),
    { message: "At least one name or email is required to search Slack." },
  );

const requestSchema = z.union([
  userSchema.extend({ roster: rosterSchema }),
  z.object({
    mode: z.literal("all"),
    roster: rosterSchema,
    users: z.array(userSchema).min(1),
    confirmPendingFlags: z.boolean().optional(),
  }),
]);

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

    if (!("mode" in parsed.data)) {
      const user = parsed.data;
      const snapshot = await lookupAndSaveOffboardingSlackThreadForUser({
        userId: user.userId ?? null,
        email: user.email ?? user.csvEmail ?? null,
        matchedDisplayName: user.matchedDisplayName ?? null,
        csvName: user.csvName ?? null,
        csvEmail: user.csvEmail ?? user.email ?? null,
      });
      const statusUpdate =
        user.rowId && user.workflowStatus
          ? await promoteOffboardingStatusToThreadCreatedIfNeeded({
              roster: user.roster,
              userId: user.userId ?? null,
              csvEmail: user.csvEmail ?? user.email ?? null,
              rowId: user.rowId,
              workflowStatus: user.workflowStatus,
              slackThread: snapshot,
            })
          : null;
      return NextResponse.json({
        snapshot,
        statusUpdate,
      });
    }

    const snapshots = await lookupAndSaveOffboardingSlackThreadsForUsers(
      parsed.data.users.map((user) => ({
        userId: user.userId ?? null,
        email: user.email ?? user.csvEmail ?? null,
        matchedDisplayName: user.matchedDisplayName ?? null,
        csvName: user.csvName ?? null,
        csvEmail: user.csvEmail ?? user.email ?? null,
      })),
    );

    const statusUpdatesByRowId: Record<
      string,
      NonNullable<Awaited<ReturnType<typeof promoteOffboardingStatusToThreadCreatedIfNeeded>>>
    > = {};
    for (const user of parsed.data.users) {
      if (!user.rowId || !user.workflowStatus) continue;
      const snapshotKey =
        user.userId ??
        user.email ??
        user.csvEmail ??
        user.csvName ??
        "unknown";
      const snapshot = snapshots[snapshotKey];
      if (!snapshot) continue;
      const statusUpdate = await promoteOffboardingStatusToThreadCreatedIfNeeded({
        roster: parsed.data.roster,
        userId: user.userId ?? null,
        csvEmail: user.csvEmail ?? user.email ?? null,
        rowId: user.rowId,
        workflowStatus: user.workflowStatus,
        slackThread: snapshot,
      });
      if (statusUpdate) statusUpdatesByRowId[user.rowId] = statusUpdate;
    }

    let flagConfirmResult:
      | Awaited<ReturnType<typeof confirmPendingSeniorReviewFlagsForOffboardingThreadUsers>>
      | null = null;

    if (parsed.data.confirmPendingFlags) {
      const usersWithThreads = parsed.data.users
        .map((user) => {
          const snapshotKey =
            user.userId ??
            user.email ??
            user.csvEmail ??
            user.csvName ??
            "unknown";
          const snapshot = snapshots[snapshotKey];
          if (snapshot?.status !== "found") return null;
          return {
            userId: user.userId ?? null,
            email: user.csvEmail ?? user.email ?? null,
          };
        })
        .filter((user): user is { userId: string | null; email: string | null } =>
          Boolean(user),
        );

      if (usersWithThreads.length > 0) {
        try {
          const cookie = await resolveFleetCookieForRequest();
          flagConfirmResult = await confirmPendingSeniorReviewFlagsForOffboardingThreadUsers({
            cookie,
            usersWithThreads,
          });
        } catch (error) {
          flagConfirmResult = {
            confirmedCount: 0,
            skippedNoPendingCount: 0,
            failed: [],
            refreshedSnapshot: false,
            error:
              error instanceof Error
                ? error.message
                : "Failed to confirm pending senior review flags.",
          };
        }
      }
    }

    return NextResponse.json({ snapshots, statusUpdatesByRowId, flagConfirmResult });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to search Slack threads";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
