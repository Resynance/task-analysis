/** Client-safe Slack engagement helpers (no fs / better-sqlite3). */

export type ActiveMemberRosterScope = "pod" | "channel";

export type ActiveMemberRosterWindow = {
  activeCount: number;
  rosterCount: number;
  rosterScope: ActiveMemberRosterScope;
};

export function formatActiveMemberRosterDetail(
  window: ActiveMemberRosterWindow,
): string {
  const noun =
    window.rosterScope === "pod" ? "pod members" : "channel roster members";
  return `${window.activeCount} of ${window.rosterCount} ${noun} posted`;
}
