/**
 * NDJSON events from `POST /api/special-projects/openclaw/issue-tracker/run`.
 */

import type { OpenclawIssueTrackerRunReport } from "@/lib/openclaw-issue-tracker-types";

export type OpenclawIssueTrackerStreamStart = {
  type: "start";
  total: number;
  fetchingFromSlack: boolean;
  isFirstRun: boolean;
};

export type OpenclawIssueTrackerStreamProgress = {
  type: "progress";
  completed: number;
  total: number;
  label: string;
};

export type OpenclawIssueTrackerStreamComplete = {
  type: "complete";
  ok: true;
  id: string;
  createdAt: string;
  report: OpenclawIssueTrackerRunReport;
};

export type OpenclawIssueTrackerStreamError = {
  type: "error";
  message: string;
};

export type OpenclawIssueTrackerStreamKeepalive = {
  type: "keepalive";
};

export type OpenclawIssueTrackerStreamEvent =
  | OpenclawIssueTrackerStreamStart
  | OpenclawIssueTrackerStreamProgress
  | OpenclawIssueTrackerStreamKeepalive
  | OpenclawIssueTrackerStreamComplete
  | OpenclawIssueTrackerStreamError;
