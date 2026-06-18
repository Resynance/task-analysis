-- Mirror schema for task-analysis SQLite (Prisma) → hosted Supabase Postgres.
-- The app continues to use local SQLite; this schema is refreshed by tooling only.
-- Keep in sync with prisma/schema.prisma (table + column names match Prisma defaults).

CREATE SCHEMA IF NOT EXISTS task_analysis_mirror;

CREATE TABLE IF NOT EXISTS task_analysis_mirror."_MirrorSyncState" (
  id TEXT PRIMARY KEY DEFAULT 'latest',
  synced_at TIMESTAMPTZ NOT NULL,
  sqlite_path TEXT NOT NULL,
  table_counts JSONB NOT NULL,
  duration_ms INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS task_analysis_mirror."LlmSettings" (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  "openrouterBaseUrl" TEXT,
  "openrouterModel" TEXT,
  "openrouterApiKey" TEXT,
  "lmstudioBaseUrl" TEXT,
  "lmstudioModel" TEXT,
  "openrouterHttpReferer" TEXT,
  "openrouterAppTitle" TEXT,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  "remoteApiBaseUrl" TEXT,
  "remoteApiKey" TEXT,
  "remoteApiModel" TEXT,
  "lmstudioConcurrency" INTEGER,
  "openrouterConcurrency" INTEGER
);

CREATE TABLE IF NOT EXISTS task_analysis_mirror."OpenRouterApiAuditLog" (
  id TEXT PRIMARY KEY,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  source TEXT NOT NULL,
  model TEXT NOT NULL,
  "promptTokens" INTEGER,
  "completionTokens" INTEGER,
  "totalTokens" INTEGER,
  "costUsd" DOUBLE PRECISION,
  "completionId" TEXT
);

CREATE INDEX IF NOT EXISTS "OpenRouterApiAuditLog_createdAt_idx"
  ON task_analysis_mirror."OpenRouterApiAuditLog" ("createdAt");

CREATE TABLE IF NOT EXISTS task_analysis_mirror."Guideline" (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  content TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS task_analysis_mirror."CoachingInsight" (
  id TEXT PRIMARY KEY,
  "projectKey" TEXT NOT NULL DEFAULT '',
  "envKey" TEXT NOT NULL,
  "guidelineScopeKey" TEXT NOT NULL DEFAULT 'all',
  "reportJson" JSONB NOT NULL,
  summary TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "CoachingInsight_projectKey_envKey_guidelineScopeKey_key"
  ON task_analysis_mirror."CoachingInsight" ("projectKey", "envKey", "guidelineScopeKey");

CREATE TABLE IF NOT EXISTS task_analysis_mirror."PrunedTaskAnalysis" (
  id TEXT PRIMARY KEY,
  "projectKey" TEXT NOT NULL DEFAULT '',
  "envKey" TEXT NOT NULL,
  "guidelineScopeKey" TEXT NOT NULL DEFAULT 'all',
  "reportJson" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "PrunedTaskAnalysis_projectKey_envKey_guidelineScopeKey_key"
  ON task_analysis_mirror."PrunedTaskAnalysis" ("projectKey", "envKey", "guidelineScopeKey");

CREATE TABLE IF NOT EXISTS task_analysis_mirror."UserCoachingInsight" (
  "userKey" TEXT PRIMARY KEY,
  "reportJson" JSONB NOT NULL,
  "updatedAt" TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS task_analysis_mirror."MentorshipPod" (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS task_analysis_mirror."MentorshipPodCoachingInsight" (
  "podId" TEXT PRIMARY KEY,
  "reportJson" JSONB NOT NULL,
  "updatedAt" TIMESTAMPTZ NOT NULL,
  CONSTRAINT "MentorshipPodCoachingInsight_podId_fkey"
    FOREIGN KEY ("podId") REFERENCES task_analysis_mirror."MentorshipPod"(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS task_analysis_mirror."MentorshipCrossPodAnalysis" (
  id TEXT PRIMARY KEY DEFAULT 'latest',
  "reportJson" JSONB NOT NULL,
  "updatedAt" TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS task_analysis_mirror."WeeklySlackSummaryRun" (
  id TEXT PRIMARY KEY,
  "reportJson" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "WeeklySlackSummaryRun_createdAt_idx"
  ON task_analysis_mirror."WeeklySlackSummaryRun" ("createdAt");

CREATE TABLE IF NOT EXISTS task_analysis_mirror."PodMembership" (
  id TEXT PRIMARY KEY,
  "podId" TEXT NOT NULL,
  "userKey" TEXT NOT NULL,
  role TEXT NOT NULL,
  CONSTRAINT "PodMembership_podId_fkey"
    FOREIGN KEY ("podId") REFERENCES task_analysis_mirror."MentorshipPod"(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "PodMembership_podId_userKey_key"
  ON task_analysis_mirror."PodMembership" ("podId", "userKey");

CREATE INDEX IF NOT EXISTS "PodMembership_podId_idx"
  ON task_analysis_mirror."PodMembership" ("podId");

CREATE TABLE IF NOT EXISTS task_analysis_mirror."OpenclawIssueTrackerRun" (
  id TEXT PRIMARY KEY,
  "reportJson" JSONB NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS "OpenclawIssueTrackerRun_createdAt_idx"
  ON task_analysis_mirror."OpenclawIssueTrackerRun" ("createdAt");

CREATE TABLE IF NOT EXISTS task_analysis_mirror."OpenclawWorld" (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  body TEXT NOT NULL,
  "bodyFormat" TEXT NOT NULL DEFAULT 'text',
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "updatedAt" TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS "OpenclawWorld_updatedAt_idx"
  ON task_analysis_mirror."OpenclawWorld" ("updatedAt");

CREATE TABLE IF NOT EXISTS task_analysis_mirror."Prompt" (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  "guidelineId" TEXT NOT NULL,
  score TEXT,
  rationale TEXT,
  "analyzedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "sourceId" TEXT,
  "sourceKey" TEXT,
  "projectKey" TEXT NOT NULL DEFAULT '',
  "envKey" TEXT,
  "versionNo" INTEGER,
  "taskModality" TEXT,
  "sourceCreated" TIMESTAMPTZ,
  extra JSONB,
  "analysisClarification" JSONB,
  CONSTRAINT "Prompt_guidelineId_fkey"
    FOREIGN KEY ("guidelineId") REFERENCES task_analysis_mirror."Guideline"(id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS "Prompt_sourceId_key"
  ON task_analysis_mirror."Prompt" ("sourceId");

CREATE INDEX IF NOT EXISTS "Prompt_sourceKey_idx"
  ON task_analysis_mirror."Prompt" ("sourceKey");

CREATE INDEX IF NOT EXISTS "Prompt_projectKey_idx"
  ON task_analysis_mirror."Prompt" ("projectKey");

CREATE INDEX IF NOT EXISTS "Prompt_envKey_idx"
  ON task_analysis_mirror."Prompt" ("envKey");

CREATE TABLE IF NOT EXISTS task_analysis_mirror."Feedback" (
  id TEXT PRIMARY KEY,
  body TEXT NOT NULL,
  "guidelineId" TEXT,
  score TEXT,
  rationale TEXT,
  "analyzedAt" TIMESTAMPTZ,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  "sourceFeedbackId" TEXT NOT NULL,
  "taskId" TEXT,
  "taskKey" TEXT,
  "projectKey" TEXT NOT NULL DEFAULT '',
  "envKey" TEXT,
  "createdById" TEXT,
  "createdByName" TEXT,
  "createdByEmail" TEXT,
  "sourceCreated" TIMESTAMPTZ,
  extra JSONB,
  CONSTRAINT "Feedback_guidelineId_fkey"
    FOREIGN KEY ("guidelineId") REFERENCES task_analysis_mirror."Guideline"(id) ON DELETE SET NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "Feedback_sourceFeedbackId_key"
  ON task_analysis_mirror."Feedback" ("sourceFeedbackId");

CREATE INDEX IF NOT EXISTS "Feedback_projectKey_idx"
  ON task_analysis_mirror."Feedback" ("projectKey");

CREATE INDEX IF NOT EXISTS "Feedback_envKey_idx"
  ON task_analysis_mirror."Feedback" ("envKey");

CREATE INDEX IF NOT EXISTS "Feedback_taskKey_idx"
  ON task_analysis_mirror."Feedback" ("taskKey");
