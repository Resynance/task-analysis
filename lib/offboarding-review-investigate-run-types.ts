export type OffboardingInvestigateStepId =
  | "authenticity"
  | "pangram_writer_authenticity"
  | "similarity"
  | "templating"
  | "feedback_follow_through"
  | "high_rejection";

export type OffboardingInvestigateStepStatus =
  | "pending"
  | "running"
  | "succeeded"
  | "failed"
  | "skipped";

export type OffboardingInvestigateRunStatus = "running" | "succeeded" | "failed";

export type OffboardingInvestigateStep = {
  id: OffboardingInvestigateStepId;
  label: string;
  status: OffboardingInvestigateStepStatus;
  startedAtIso: string | null;
  finishedAtIso: string | null;
  error: string | null;
};

export type OffboardingInvestigateRun = {
  runId: string;
  userKey: string;
  userId: string;
  email: string | null;
  displayName: string;
  relevantTaskIds: string[];
  status: OffboardingInvestigateRunStatus;
  steps: OffboardingInvestigateStep[];
  startedAtIso: string;
  finishedAtIso: string | null;
  error: string | null;
};
