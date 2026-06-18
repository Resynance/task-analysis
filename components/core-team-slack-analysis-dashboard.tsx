"use client";

import { Fragment, useCallback, useMemo, useState } from "react";
import { CoreTeamApplicationsSlackControls } from "@/components/core-team-applications-slack-controls";
import { CoreTeamSlackAnalysisEngagementPanel } from "@/components/core-team-slack-analysis-engagement-panel";
import type { CoreTeamApplicationsSlackArchiveStatus } from "@/lib/core-team-applications-slackdump";
import { slackEngagementGradeLabel } from "@/lib/core-team-applications-shared";
import {
  CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS,
  coreTeamSlackAnalysisShortChannelLabel,
  coreTeamSlackAnalysisUserPrimaryLabel,
  type CoreTeamSlackAnalysisDashboard,
  type CoreTeamSlackAnalysisUserRow,
} from "@/lib/core-team-slack-analysis-shared";

function formatWhen(iso: string | null): string {
  if (!iso) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function CoreTeamSlackAnalysisDashboard({
  initialData,
  slackArchive,
}: {
  initialData: CoreTeamSlackAnalysisDashboard;
  slackArchive: CoreTeamApplicationsSlackArchiveStatus;
}) {
  const [query, setQuery] = useState("");
  const [users, setUsers] = useState(initialData.users);
  const [expandedSlackUserIds, setExpandedSlackUserIds] = useState<Set<string>>(
    () => new Set(),
  );

  const filteredUsers = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return users;
    return users.filter((user) => {
      const haystack = [
        user.slackLabel,
        user.displayName,
        user.email,
        user.username,
        user.slackUserId,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [users, query]);

  const toggleExpanded = useCallback((slackUserId: string) => {
    setExpandedSlackUserIds((current) => {
      const next = new Set(current);
      if (next.has(slackUserId)) next.delete(slackUserId);
      else next.add(slackUserId);
      return next;
    });
  }, []);

  const updateUser = useCallback((next: CoreTeamSlackAnalysisUserRow) => {
    setUsers((current) =>
      current.map((user) =>
        user.slackUserId === next.slackUserId ? next : user,
      ),
    );
    setExpandedSlackUserIds((current) => new Set(current).add(next.slackUserId));
  }, []);

  const detailColSpan = 6 + initialData.channelNames.length;

  return (
    <div className="flex flex-col gap-6">
      <CoreTeamApplicationsSlackControls initialStatus={slackArchive} />

      <section className="rounded-2xl border border-zinc-800/90 bg-zinc-900/40 p-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-zinc-300">
              {filteredUsers.length} user{filteredUsers.length === 1 ? "" : "s"} with activity in
              the last {CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS} days across{" "}
              {initialData.channelNames.length} designer channels
              {initialData.excludedCoreTeamMemberCount > 0
                ? ` (${initialData.excludedCoreTeamMemberCount} in #${coreTeamSlackAnalysisShortChannelLabel(initialData.excludeChannelName)} hidden)`
                : ""}
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Archive: <code className="text-zinc-400">{initialData.archiveSqlitePath}</code>
              {initialData.usingWeeklyFallback ? " (weekly summary fallback)" : ""}
              {" · "}Updated {formatWhen(initialData.archiveUpdatedAtIso)}
              {initialData.computedAtIso
                ? ` · Computed ${formatWhen(initialData.computedAtIso)}`
                : ""}
              {" · "}Window {formatWhen(initialData.activityWindow.sinceIso)} –{" "}
              {formatWhen(initialData.activityWindow.untilIso)}
            </p>
          </div>
          <label className="flex min-w-[14rem] flex-col gap-1 text-xs text-zinc-500">
            Filter users
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Name, email, or Slack id"
              className="rounded-lg border border-zinc-700 bg-zinc-950/60 px-3 py-2 text-sm text-zinc-200 placeholder:text-zinc-600"
            />
          </label>
        </div>

        {initialData.unavailableReason ? (
          <p className="mt-4 text-sm text-amber-200/80">{initialData.unavailableReason}</p>
        ) : null}

        {filteredUsers.length === 0 ? (
          <p className="mt-6 text-sm text-zinc-500">
            {users.length === 0
              ? "No human messages found in the archived designer channels yet."
              : "No users match your filter."}
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-zinc-800/80 text-left text-xs uppercase tracking-wide text-zinc-500">
                  <th className="px-3 py-2 font-medium">#</th>
                  <th className="px-3 py-2 font-medium">User</th>
                  <th className="px-3 py-2 font-medium text-right">Messages</th>
                  <th className="px-3 py-2 font-medium text-right">Responses</th>
                  <th className="px-3 py-2 font-medium text-right">Total</th>
                  <th className="px-3 py-2 font-medium">LLM review</th>
                  {initialData.channelNames.map((channelName) => (
                    <th
                      key={channelName}
                      className="px-3 py-2 font-medium text-right font-[family-name:var(--font-mono)] text-[10px] normal-case tracking-normal text-zinc-600"
                    >
                      #{coreTeamSlackAnalysisShortChannelLabel(channelName)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredUsers.map((user, index) => {
                  const expanded = expandedSlackUserIds.has(user.slackUserId);
                  const engagement = user.slackEngagement;
                  return (
                    <Fragment key={user.slackUserId}>
                      <tr className="border-b border-zinc-800/50 align-top last:border-0">
                        <td className="px-3 py-2 text-xs text-zinc-600">{index + 1}</td>
                        <td className="px-3 py-2">
                          <p className="font-medium text-zinc-100">
                            {coreTeamSlackAnalysisUserPrimaryLabel(user)}
                          </p>
                          {user.email ? (
                            <p className="text-xs text-zinc-500">{user.email}</p>
                          ) : null}
                          {user.slackLabel &&
                          coreTeamSlackAnalysisUserPrimaryLabel(user) !== user.slackUserId ? (
                            <p className="mt-0.5 font-[family-name:var(--font-mono)] text-[10px] text-zinc-600">
                              {user.slackUserId}
                            </p>
                          ) : !user.slackLabel && !user.username ? (
                            <p className="mt-0.5 font-[family-name:var(--font-mono)] text-[10px] text-zinc-600">
                              {user.slackUserId}
                            </p>
                          ) : null}
                        </td>
                        <td className="px-3 py-2 text-right text-zinc-300">{user.messageCount}</td>
                        <td className="px-3 py-2 text-right text-zinc-300">{user.responseCount}</td>
                        <td className="px-3 py-2 text-right font-medium text-zinc-100">
                          {user.totalActivity}
                        </td>
                        <td className="px-3 py-2">
                          <button
                            type="button"
                            onClick={() => toggleExpanded(user.slackUserId)}
                            className="flex flex-col items-start gap-1 text-left text-xs text-violet-200/90 transition hover:text-violet-100"
                          >
                            {engagement ? (
                              <span className="text-zinc-400">
                                {slackEngagementGradeLabel(engagement.helpfulnessGrade)} /{" "}
                                {slackEngagementGradeLabel(engagement.engagementGrade)}
                              </span>
                            ) : (
                              <span className="text-zinc-600">Not analyzed</span>
                            )}
                            <span className="text-[10px] text-zinc-500">
                              {expanded ? "Hide review" : "Open review"}
                            </span>
                          </button>
                        </td>
                        {user.channels.map((channel) => (
                          <td
                            key={`${user.slackUserId}-${channel.channelName}`}
                            className="px-3 py-2 text-right text-xs text-zinc-500"
                          >
                            {channel.messageCount} / {channel.responseCount}
                          </td>
                        ))}
                      </tr>
                      {expanded ? (
                        <tr className="border-b border-zinc-800/50 bg-zinc-950/30">
                          <td className="px-3 py-4" colSpan={detailColSpan}>
                            <CoreTeamSlackAnalysisEngagementPanel
                              user={user}
                              onUpdated={updateUser}
                            />
                          </td>
                        </tr>
                      ) : null}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs text-zinc-600">
        Counts and LLM reviews use messages from the last{" "}
        {CORE_TEAM_SLACK_ANALYSIS_WINDOW_DAYS} days only. Messages are top-level posts;
        responses are thread replies. Channel columns show{" "}
        <span className="font-[family-name:var(--font-mono)] text-zinc-500">messages / responses</span>
        . Users in{" "}
        <span className="font-[family-name:var(--font-mono)] text-zinc-500">
          #{coreTeamSlackAnalysisShortChannelLabel(initialData.excludeChannelName)}
        </span>{" "}
        are excluded as existing core team members (roster from the weekly Slack summary
        archive). Open a row&apos;s LLM review to run the same helpfulness / engagement
        analysis used on core team applicants.
      </p>
    </div>
  );
}
