/** Slack channel for offboarding task designer discussions. */
export const OFFBOARDING_REVIEW_SLACK_CHANNEL_ID =
  process.env.OFFBOARDING_REVIEW_SLACK_CHANNEL_ID?.trim() || "";

export const OFFBOARDING_REVIEW_SLACK_CHANNEL_NAME = "offboarding-task-designers";

/** Default Fleet AI workspace subdomain for archive permalinks. */
export const OFFBOARDING_REVIEW_SLACK_WORKSPACE =
  process.env.SLACK_WORKSPACE_SUBDOMAIN?.trim() || "fleet-ai";
