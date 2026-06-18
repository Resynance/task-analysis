/**
 * Git-tracked path patterns that must not be pushed — runtime **data**.
 * Logic (app code, Python exporters, fleet-api-config.json, slackdump TOML config) is allowed.
 *
 * Keep in sync with `.gitignore`.
 */

/** @type {{ re: RegExp; msg: string }[]} */
export const projectDataDenyPatterns = [
  // Repo-root Slack / feature data trees
  { re: /^mentorship\//, msg: "mentorship/ local exports (CSV, slackdump)" },
  { re: /^weekly-slack-summary\//, msg: "weekly-slack-summary/ slackdump data" },
  { re: /^writer-quality-analysis\//, msg: "writer-quality-analysis/ slackdump data" },
  { re: /^ext-fleet-environment-qa\/slackdump-archive\//, msg: "ext-fleet-environment-qa slackdump archive" },
  { re: /^ext-fleet-environment-qa\/export\//, msg: "ext-fleet-environment-qa Slack JSON export" },
  {
    re: /^ext-fleet-environment-qa\/nancy-power-.*\.(json|pdf)$/i,
    msg: "ext-fleet-environment-qa Nancy Power analysis export",
  },
  {
    re: /^ext-fleet-environment-qa\/manual-canvas-versions\/(?!README\.md$).+/i,
    msg: "ext-fleet-environment-qa manual canvas investigation artifacts",
  },
  { re: /^channels-[^/]+\.json$/i, msg: "Slack channel export JSON" },
  { re: /^\.playwright-mcp\//, msg: "Playwright MCP scratch logs" },

  // Slack archives and media (any path)
  { re: /\/slackdump-archive\//, msg: "slackdump archive tree" },
  { re: /\/slackdump-refresh-test\//, msg: "slackdump refresh test tree" },
  { re: /\/__uploads\//, msg: "Slack upload artifacts" },
  { re: /\.(mp4|mov|m4v|webm)$/i, msg: "video attachment" },
  { re: /\.sqlite(-journal)?$/i, msg: "sqlite archive" },

  // projects/ runtime exports
  { re: /^projects\/[^/]+\/fleet-tasks\//, msg: "projects fleet-tasks export" },
  { re: /^projects\/[^/]+\/fleet-feedback\//, msg: "projects fleet-feedback export" },
  { re: /^projects\/[^/]+\/snapshot\.json$/, msg: "projects snapshot.json" },
  { re: /^projects\/[^/]+\/added-users\.json$/, msg: "projects added-users.json" },
  { re: /^projects\/[^/]+\/applicants\.json$/, msg: "projects applicants.json" },
  { re: /^projects\/[^/]+\/qa-added-users\.json$/, msg: "projects qa-added-users.json" },
  { re: /^projects\/[^/]+\/removed-users\.json$/, msg: "projects removed-users.json" },
  { re: /^projects\/[^/]+\/qa-removed-users\.json$/, msg: "projects qa-removed-users.json" },
  { re: /^projects\/[^/]+\/expert-task-stats\.json$/, msg: "projects expert-task-stats.json" },
  { re: /^projects\/[^/]+\/user-statuses\.json$/, msg: "projects user-statuses.json" },
  { re: /^projects\/[^/]+\/qa-user-statuses\.json$/, msg: "projects qa-user-statuses.json" },
  { re: /^projects\/[^/]+\/user-notes\.json$/, msg: "projects user-notes.json" },
  { re: /^projects\/[^/]+\/qa-user-notes\.json$/, msg: "projects qa-user-notes.json" },
  { re: /^projects\/[^/]+\/qa-flagged-reviewers\.csv$/i, msg: "projects qa-flagged-reviewers.csv" },
  { re: /^projects\/[^/]+\/results\.json$/, msg: "projects results.json" },
  {
    re: /^projects\/[^/]+\/investigate-runs\//,
    msg: "projects investigate-runs orchestrator state",
  },
  {
    re: /^projects\/[^/]+\/fleet-profile-cache\.json$/,
    msg: "projects fleet-profile-cache.json",
  },
  {
    re: /^projects\/[^/]+\/slack-engagement-analysis\.json$/,
    msg: "projects slack-engagement-analysis.json",
  },
  {
    re: /^projects\/[^/]+\/slack-analysis-engagement\.json$/,
    msg: "projects slack-analysis-engagement.json",
  },
  {
    re: /^projects\/senior-review-flags\/flagger-feedback-counts\.json$/,
    msg: "projects senior-review-flags flagger-feedback-counts.json",
  },
  {
    re: /^projects\/[^/]+\/[a-z]+-reports\.json$/,
    msg: "projects *-reports.json export",
  },
  {
    re: /^projects\/[^/]+\/recent-tasks-feedback-analysis\.json$/,
    msg: "projects recent-tasks-feedback-analysis.json",
  },
  {
    re: /^projects\/[^/]+\/feedback-follow-through-context\.json$/,
    msg: "projects feedback-follow-through-context.json",
  },
  {
    re: /^projects\/[^/]+\/qa-feedback-conflicts-analysis\.json$/,
    msg: "projects qa-feedback-conflicts-analysis.json",
  },
  {
    re: /^projects\/[^/]+\/reports-batch\//,
    msg: "projects reports-batch output",
  },
  {
    re: /^projects\/[^/]+\/interest-application-responses\.json$/,
    msg: "projects interest-application-responses.json",
  },
  {
    re: /^projects\/[^/]+\/interest-application\.csv$/,
    msg: "projects interest-application.csv",
  },
  {
    re: /^projects\/[^/]+\/detection-results\.json$/,
    msg: "projects detection-results.json",
  },
  { re: /^projects\/fleet-graded-assessments\//, msg: "graded assessments export tree" },
  { re: /^projects\/.*\/workflow-steps-by-task\//, msg: "projects workflow-steps-by-task export" },
  {
    re: /^projects\/.*\/workflow-steps-by-task-last-[^/]+\//,
    msg: "projects workflow-steps-by-task timeboxed export",
  },
  { re: /^projects\/.*\/reports\//, msg: "projects reports/ export tree" },
  { re: /^projects\/.*\/reports\.[^/]+\//, msg: "projects reports.* partial export tree" },
  { re: /^projects\/.*\/openclaw-audit-reports\//, msg: "projects openclaw-audit-reports" },
  { re: /^projects\/pm\/.*\/task_[^/]+\//, msg: "projects pm task_* transcript folder" },
  { re: /^projects\/.*\/tasks_created_after_export/i, msg: "projects tasks_created_after_export JSON" },
  { re: /^projects\/.*\/tasks_last_/i, msg: "projects tasks_last_* JSON export" },
  { re: /^projects\/.*\/run[^/]*\.json$/i, msg: "projects run transcript JSON" },
  { re: /^projects\/.*\/tasks\.json$/i, msg: "projects tasks.json export" },
  { re: /^projects\/.*\/conversation\.json$/i, msg: "projects conversation.json export" },
  { re: /^projects\/.*\/skills-discussion\.json$/i, msg: "projects skills-discussion.json export" },
  { re: /^projects\/.*\/production_tasks/i, msg: "projects production_tasks export JSON" },
  { re: /^projects\/.*\/channels-[^/]+\.json$/i, msg: "projects Slack channel export JSON" },
  { re: /^projects\/.*\/fleet_task_rsc_defaults\.json$/i, msg: "projects fleet RSC defaults export" },
  { re: /^projects\/openclaw\/trace-exports\/openclaw_portal_defaults\.json$/i, msg: "portal defaults (use .example.json)" },
  { re: /^projects\/pm\/[^/]+\/_/i, msg: "projects pm scratch files" },
  { re: /^projects\/.*\.csv$/i, msg: "projects CSV (PII inputs)" },
  { re: /^projects\/.*\.pdf$/i, msg: "projects PDF export" },
  { re: /^projects\/.*\.html$/i, msg: "projects HTML scrape/export" },
  { re: /^projects\/.*\.har$/i, msg: "projects HAR capture" },
  { re: /^projects\/.*\.log$/i, msg: "projects log file" },
  { re: /^projects\/.*\/\.env/i, msg: "projects env file" },
  { re: /^projects\/.*\/\.fleet_cookie/i, msg: "projects session cookie scratch" },
  { re: /^projects\/\.fleet-session\.json$/i, msg: "Fleet session store" },
  { re: /^projects\/\.fleet-chrome-profile\//, msg: "Fleet browser login profile" },
  { re: /^projects\/\.fleet-browser-profile\//, msg: "Fleet browser login profile (legacy)" },
  { re: /^projects\/.*\/\.portal_cookie/i, msg: "projects portal cookie scratch" },
  { re: /^projects\/.*\/tasks_\.json$/i, msg: "projects tasks_*.json export" },
  { re: /^projects\/.*\/tasks_[^/]+\.json$/i, msg: "projects tasks_*.json export" },
  { re: /^projects\/pm\/[^/]+\/sessions\.txt$/i, msg: "projects pm sessions.txt" },

  { re: /^users\/.*\.json$/i, msg: "users/ JSON export (PII)" },
  { re: /^users-[^/]+\.json$/i, msg: "repo-root Slack users JSON export (PII)" },

  { re: /^docs\/.*\.local\.md$/i, msg: "local operator doc (share out-of-band)" },

  { re: /^packages\/.*\.local(\/|$)/i, msg: "local handoff package (share out-of-band)" },
  { re: /^packages\/.*\.local\.zip$/i, msg: "local handoff package zip (share out-of-band)" },
];
