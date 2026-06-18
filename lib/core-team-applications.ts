import "server-only";

import { existsSync } from "node:fs";
import type { PrismaClient } from "@/generated/prisma/client";
import {
  appendCoreTeamApplicantRecord,
  getCoreTeamApplicantsAbsolutePath,
  loadCoreTeamApplicantRecords,
  removeCoreTeamApplicantRecord,
  updateCoreTeamApplicantSlackUserIds,
  type CoreTeamApplicantRecord,
} from "@/lib/core-team-applications-applicants";
import { normalizeManualSlackUserIds } from "@/lib/core-team-applications-slack-user-ids";
import { computeApplicantSlackSnapshot } from "@/lib/core-team-applications-slack-stats";
import { loadCoreTeamApplicantSlackEngagementAnalysis } from "@/lib/core-team-applications-slack-engagement-store";
import {
  loadCoreTeamApplicationsSlackArchiveStatus,
} from "@/lib/core-team-applications-slackdump";
import type {
  CoreTeamApplicant,
  CoreTeamApplicantFetchDataResult,
  CoreTeamApplicantFeedbackSnapshot,
  CoreTeamApplicantLookupMatch,
  CoreTeamApplicantTasksSnapshot,
  CoreTeamApplicationsDashboard,
} from "@/lib/core-team-applications-shared";
import {
  fetchAndSaveOffboardingUserFleetFeedback,
  loadOffboardingFleetFeedbackFile,
} from "@/lib/offboarding-review-fleet-feedback";
import {
  fetchAndSaveOffboardingUserFleetTasks,
  fleetExpertDashboardUrl,
  loadOffboardingFleetTasksFile,
} from "@/lib/offboarding-review-fleet-tasks";
import {
  lookupOffboardingReviewUsers,
  resolveOffboardingReviewUserQuery,
} from "@/lib/offboarding-review-user-lookup";
import {
  getCoreTeamInterestSurveyStatus,
  loadCoreTeamInterestSurveyForApplicant,
} from "@/lib/core-team-applications-interest-survey";
import {
  getCoreTeamShortlistStatus,
  loadCoreTeamShortlistForApplicant,
} from "@/lib/core-team-applications-shortlist";
import { fetchFleetExpertBasicInfo } from "@/lib/fleet-expert-basic-info";
import { parseFleetExpertProfileUrl } from "@/lib/fleet-expert-profile-url";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

const emptyTasksSnapshot = (): CoreTeamApplicantTasksSnapshot => ({
  fetchedAtIso: null,
  taskCount: null,
  ingestedCount: null,
  missingCount: null,
});

const emptyFeedbackSnapshot = (): CoreTeamApplicantFeedbackSnapshot => ({
  fetchedAtIso: null,
  feedbackCount: null,
  ingestedCount: null,
  missingCount: null,
  approvedCount: null,
  rejectedCount: null,
});

function tasksSnapshotFromFleetFile(userId: string): CoreTeamApplicantTasksSnapshot {
  const file = loadOffboardingFleetTasksFile(userId);
  if (!file) return emptyTasksSnapshot();
  return {
    fetchedAtIso: file.fetchedAtIso,
    taskCount: file.taskCount,
    ingestedCount: file.ingestedCount,
    missingCount: file.missingCount,
  };
}

function feedbackSnapshotFromFleetFile(userId: string): CoreTeamApplicantFeedbackSnapshot {
  const file = loadOffboardingFleetFeedbackFile(userId);
  if (!file) return emptyFeedbackSnapshot();
  return {
    fetchedAtIso: file.fetchedAtIso,
    feedbackCount: file.feedbackCount,
    ingestedCount: file.ingestedCount,
    missingCount: file.missingCount,
    approvedCount: file.approvedCount,
    rejectedCount: file.rejectedCount,
  };
}

function applicantFromRecord(record: CoreTeamApplicantRecord): CoreTeamApplicant {
  let fleetExpertUrl: string | null = null;
  try {
    fleetExpertUrl = fleetExpertDashboardUrl(record.userId);
  } catch {
    fleetExpertUrl = null;
  }

  const slackUserIds = normalizeManualSlackUserIds(record.slackUserIds);

  return {
    userId: record.userId,
    displayName: record.displayName,
    email: record.email,
    notes: record.notes,
    slackUserIds,
    addedAtIso: record.addedAtIso,
    fleetExpertUrl,
    tasks: tasksSnapshotFromFleetFile(record.userId),
    feedback: feedbackSnapshotFromFleetFile(record.userId),
    slack: computeApplicantSlackSnapshot({
      userId: record.userId,
      email: record.email,
      displayName: record.displayName,
      slackUserIds,
    }),
    slackEngagement: loadCoreTeamApplicantSlackEngagementAnalysis(record.userId),
    interestSurvey: loadCoreTeamInterestSurveyForApplicant({ email: record.email }),
    shortlist: loadCoreTeamShortlistForApplicant({ email: record.email }),
  };
}

export async function loadCoreTeamApplicationsDashboard(): Promise<CoreTeamApplicationsDashboard> {
  const filePath = getCoreTeamApplicantsAbsolutePath();
  const records = loadCoreTeamApplicantRecords();
  return {
    applicants: records.map(applicantFromRecord),
    applicantsFilePath: filePath,
    applicantsFileExists: existsSync(filePath),
    interestSurvey: getCoreTeamInterestSurveyStatus(),
    shortlist: getCoreTeamShortlistStatus(),
    slackArchive: loadCoreTeamApplicationsSlackArchiveStatus(),
  };
}

export async function addCoreTeamApplicant(input: {
  userId: string;
  displayName: string;
  email?: string | null;
  notes?: string | null;
}): Promise<{ applicant: CoreTeamApplicant; alreadyListed: boolean }> {
  const { record, alreadyListed } = await appendCoreTeamApplicantRecord({
    userId: input.userId,
    displayName: input.displayName,
    email: input.email ?? null,
    notes: input.notes ?? null,
  });
  return { applicant: applicantFromRecord(record), alreadyListed };
}

export async function removeCoreTeamApplicant(userId: string): Promise<boolean> {
  return removeCoreTeamApplicantRecord(userId);
}

export async function addCoreTeamApplicantByQuery(
  query: string,
  notes: string | null,
  options: { cookie?: string | null } = {},
): Promise<
  | { kind: "added"; applicant: CoreTeamApplicant; alreadyListed: boolean }
  | { kind: "ambiguous"; matches: CoreTeamApplicantLookupMatch[] }
  | { kind: "not_found" }
> {
  const profiles = loadUserLookupProfiles();
  const resolved = resolveOffboardingReviewUserQuery(query, profiles);
  if (!resolved) {
    const cookie = options.cookie?.trim();
    const matches = cookie
      ? await searchCoreTeamApplicantUsersWithFleet(query, cookie)
      : lookupOffboardingReviewUsers(query, profiles).map(toLookupMatch);
    if (matches.length === 0) return { kind: "not_found" };
    if (matches.length === 1) {
      const match = matches[0]!;
      const result = await addCoreTeamApplicant({
        userId: match.userId,
        displayName: match.displayName,
        email: match.email,
        notes,
      });
      return { kind: "added", ...result };
    }
    return { kind: "ambiguous", matches };
  }

  const result = await addCoreTeamApplicant({
    userId: resolved.userId,
    displayName: resolved.displayName,
    email: resolved.email,
    notes,
  });
  return { kind: "added", ...result };
}

export async function addCoreTeamApplicantByFleetProfileUrl(
  profileUrl: string,
  options: { cookie: string; notes?: string | null },
): Promise<{ applicant: CoreTeamApplicant; alreadyListed: boolean }> {
  const parsed = parseFleetExpertProfileUrl(profileUrl);
  if (!parsed) {
    throw new Error(
      "Invalid Fleet expert profile URL. Paste …/dashboard/data/experts/<user-id> or a user UUID.",
    );
  }

  const cookie = options.cookie.trim();
  if (!cookie) {
    throw new Error("Fleet session cookie is required when adding by profile URL.");
  }

  const profiles = loadUserLookupProfiles();
  const localProfile = profiles.find(
    (row) => row.id.toLowerCase() === parsed.userId.toLowerCase(),
  );

  const fleetProfile = await fetchFleetExpertBasicInfo({
    cookie,
    userId: parsed.userId,
  });

  if (fleetProfile.userId !== parsed.userId.toLowerCase()) {
    throw new Error("Fleet profile user id does not match the profile URL.");
  }

  const displayName = localProfile?.fullName ?? fleetProfile.fullName;
  const email = localProfile?.email?.toLowerCase() ?? fleetProfile.email;
  const notes =
    options.notes ??
    (localProfile
      ? `Fleet profile: ${parsed.normalizedUrl}`
      : `Added from Fleet profile URL (not in users.json): ${parsed.normalizedUrl}`);

  return addCoreTeamApplicant({
    userId: parsed.userId,
    displayName,
    email,
    notes,
  });
}

function toLookupMatch(match: {
  userId: string;
  displayName: string;
  email: string | null;
  source?: "local" | "fleet";
}): CoreTeamApplicantLookupMatch {
  return {
    userId: match.userId,
    displayName: match.displayName,
    email: match.email,
    source: match.source ?? "local",
  };
}

export async function fetchCoreTeamApplicantFleetData(
  prisma: PrismaClient,
  input: {
    cookie: string;
    userId: string;
    displayName?: string | null;
    email?: string | null;
  },
): Promise<CoreTeamApplicantFetchDataResult> {
  const [tasksResult, feedbackResult] = await Promise.all([
    fetchAndSaveOffboardingUserFleetTasks(prisma, input),
    fetchAndSaveOffboardingUserFleetFeedback(prisma, input),
  ]);

  return {
    userId: input.userId,
    tasks: {
      fetchedAtIso: tasksResult.payload.fetchedAtIso,
      taskCount: tasksResult.payload.taskCount,
      ingestedCount: tasksResult.payload.ingestedCount,
      missingCount: tasksResult.payload.missingCount,
      fleetExpertUrl: tasksResult.fleetExpertUrl,
    },
    feedback: {
      fetchedAtIso: feedbackResult.payload.fetchedAtIso,
      feedbackCount: feedbackResult.payload.feedbackCount,
      ingestedCount: feedbackResult.payload.ingestedCount,
      missingCount: feedbackResult.payload.missingCount,
      approvedCount: feedbackResult.payload.approvedCount,
      rejectedCount: feedbackResult.payload.rejectedCount,
      fleetExpertUrl: feedbackResult.fleetExpertUrl,
    },
  };
}

export function mergeApplicantFleetData(
  applicant: CoreTeamApplicant,
  fetched: CoreTeamApplicantFetchDataResult,
): CoreTeamApplicant {
  const merged: CoreTeamApplicant = {
    ...applicant,
    fleetExpertUrl: fetched.tasks.fleetExpertUrl ?? applicant.fleetExpertUrl,
    tasks: {
      fetchedAtIso: fetched.tasks.fetchedAtIso,
      taskCount: fetched.tasks.taskCount,
      ingestedCount: fetched.tasks.ingestedCount,
      missingCount: fetched.tasks.missingCount,
    },
    feedback: {
      fetchedAtIso: fetched.feedback.fetchedAtIso,
      feedbackCount: fetched.feedback.feedbackCount,
      ingestedCount: fetched.feedback.ingestedCount,
      missingCount: fetched.feedback.missingCount,
      approvedCount: fetched.feedback.approvedCount,
      rejectedCount: fetched.feedback.rejectedCount,
    },
  };
  return {
    ...merged,
    slack: computeApplicantSlackSnapshot({
      userId: merged.userId,
      email: merged.email,
      displayName: merged.displayName,
      slackUserIds: merged.slackUserIds,
    }),
  };
}

export async function setCoreTeamApplicantSlackUserIds(
  userId: string,
  slackUserIds: string[],
): Promise<{ applicant: CoreTeamApplicant } | { kind: "not_found" }> {
  const record = await updateCoreTeamApplicantSlackUserIds(userId, slackUserIds);
  if (!record) return { kind: "not_found" };
  return { applicant: applicantFromRecord(record) };
}

export function coreTeamApplicantFromRecord(record: CoreTeamApplicantRecord): CoreTeamApplicant {
  return applicantFromRecord(record);
}
