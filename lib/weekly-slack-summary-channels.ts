/** Designer / QA Slack channels summarized by the Weekly Slack Summary special project. */
export const WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES = [
  "ext-fleet-task-designers",
  "ext-fleet-task-designers-qa",
  "ext-fleet-task-designers-core",
  "ext-fleet-task-designers-senior-core",
  "ext-fleet-task-designers-p0s",
  "ext-fleet-project-computer-use",
] as const;

export type WeeklySlackSummaryChannelName =
  (typeof WEEKLY_SLACK_SUMMARY_CHANNEL_NAMES)[number];
