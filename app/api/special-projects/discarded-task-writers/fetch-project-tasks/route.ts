import { NextResponse } from "next/server";
import { z } from "zod";
import { buildDiscardedWritersDisplayNamesForProject } from "@/lib/discarded-writers-display-names";
import { ingestDiscardedFleetTasksForWritersProject } from "@/lib/discarded-task-writers-fleet-fetch";
import {
  DISCARDED_TASK_WRITERS_FETCH_WINDOW_DAYS,
  discardedWritersProjectAliasKeys,
  listDiscardedTaskWritersProjectAuthors,
} from "@/lib/discarded-task-writers-report";
import {
  fleetSessionErrorJson,
  resolveFleetCookieForRequest,
} from "@/lib/fleet-session-api";
import { ingestMissingOffboardingTasksForUsers } from "@/lib/offboarding-ingest-missing-tasks";
import { prisma } from "@/lib/prisma";
import { parseProjectFilter } from "@/lib/task-project";

const bodySchema = z.object({
  project: z.string().trim().min(1),
});

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = bodySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid request payload.", issues: parsed.error.issues },
        { status: 400 },
      );
    }

    const projectFilter = parseProjectFilter({ project: parsed.data.project });
    if (projectFilter === "all") {
      return NextResponse.json({ error: "Select a specific project." }, { status: 400 });
    }

    const cookie = await resolveFleetCookieForRequest();
    const nameByUserId = await buildDiscardedWritersDisplayNamesForProject(
      prisma,
      projectFilter,
      { cookie },
    );
    const authors = await listDiscardedTaskWritersProjectAuthors(
      prisma,
      projectFilter,
      nameByUserId,
    );

    if (authors.length === 0) {
      return NextResponse.json({
        authorCount: 0,
        usersProcessed: 0,
        totalSynced: 0,
        message:
          "No Fleet user ids found for authors with tasks in this project. Ingest a few tasks first or sync writers from Fleet.",
        users: [],
      });
    }

    const now = new Date();
    const createdSince = new Date(
      now.getTime() - DISCARDED_TASK_WRITERS_FETCH_WINDOW_DAYS * 24 * 60 * 60 * 1000,
    );

    const projectKeyFilters = [...(discardedWritersProjectAliasKeys(projectFilter) ?? [projectFilter])];

    const [directDiscarded, perAuthor] = await Promise.all([
      ingestDiscardedFleetTasksForWritersProject(prisma, {
        cookie,
        projectFilter,
        createdSince,
        nameByUserId,
      }),
      ingestMissingOffboardingTasksForUsers(prisma, {
        cookie,
        includeNonProduction: true,
        projectKeyFilters,
        createdSince,
        users: authors.map((author) => ({
          userId: author.userId,
          displayName: author.displayName,
          email: author.email,
        })),
      }),
    ]);

    const discoveredAuthorIds = new Set(
      directDiscarded.discoveredAuthors.map((author) => author.userId),
    );
    const mergedAuthors = [
      ...authors,
      ...directDiscarded.discoveredAuthors.filter(
        (author) => !authors.some((existing) => existing.userId === author.userId),
      ),
    ];

    return NextResponse.json({
      project: projectFilter,
      authorCount: mergedAuthors.length,
      discoveredAuthorCount: discoveredAuthorIds.size,
      windowDays: DISCARDED_TASK_WRITERS_FETCH_WINDOW_DAYS,
      createdSinceIso: createdSince.toISOString(),
      directDiscardedFetch: directDiscarded,
      ...perAuthor,
      totalSynced: perAuthor.totalSynced + directDiscarded.synced,
      totalSkipped: perAuthor.totalSkipped + directDiscarded.skipped,
      usersAdded: perAuthor.usersAdded + directDiscarded.usersAdded,
      usersUpdated: perAuthor.usersUpdated + directDiscarded.usersUpdated,
      message: [
        directDiscarded.tasksFetched > 0
          ? `Fleet project fetch: ${directDiscarded.synced} discarded task(s) synced (${directDiscarded.tasksFetched} fetched).`
          : null,
        perAuthor.message,
      ]
        .filter(Boolean)
        .join(" "),
    });
  } catch (error) {
    const { error: message, status } = fleetSessionErrorJson(error);
    return NextResponse.json({ error: message }, { status });
  }
}
