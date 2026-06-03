/**
 * NDJSON events from `POST /api/special-projects/weekly-slack-summary/run`.
 */

import type { WeeklySlackSummaryChannelResult } from "@/lib/weekly-slack-summary-types";

export type WeeklySlackSummaryStreamStart = {
  type: "start";
  total: number;
  channelCount: number;
  fetchingFromSlack: boolean;
};

export type WeeklySlackSummaryStreamProgress = {
  type: "progress";
  completed: number;
  total: number;
  label: string;
  channelName?: string;
};

/** One channel finished (archive + summarize when refreshing from Slack). */
export type WeeklySlackSummaryStreamChannelComplete = {
  type: "channel_complete";
  channel: WeeklySlackSummaryChannelResult;
  completed: number;
  total: number;
  meta: {
    windowStartIso: string;
    windowEndIso: string;
    windowDays: number;
    channelIndex: number;
    channelCount: number;
  };
};

export type WeeklySlackSummaryStreamComplete = {
  type: "complete";
  ok: true;
  id: string;
  createdAt: string;
};

export type WeeklySlackSummaryStreamError = {
  type: "error";
  message: string;
};

/** Keeps the HTTP connection alive during long slackdump / LLM steps. */
export type WeeklySlackSummaryStreamKeepalive = {
  type: "keepalive";
};

export type WeeklySlackSummaryStreamEvent =
  | WeeklySlackSummaryStreamStart
  | WeeklySlackSummaryStreamProgress
  | WeeklySlackSummaryStreamChannelComplete
  | WeeklySlackSummaryStreamKeepalive
  | WeeklySlackSummaryStreamComplete
  | WeeklySlackSummaryStreamError;
