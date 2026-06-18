import type { OffboardingSlackChannelMessage } from "@/lib/offboarding-review-slack-messages";

const FLEET_EXPERT_URL_RE =
  /fleetai\.com\/dashboard\/data\/experts\/[0-9a-f-]{36}|fleet-ai\.com\/dashboard\/data\/experts\/[0-9a-f-]{36}/i;
const WRITER_QUALITY_ALERT_RE = /writer quality alert\s*[—-]/i;
const COMBINED_REPORT_RE = /offboarding combined reports\s*[—-]/i;
const FORWARDED_CONCERN_RE =
  /member of my team raised a concern about one of the individuals/i;
const NAME_EMAIL_ROOT_RE =
  /^[^\n@]{2,100}\s*-\s*(?:<mailto:[^>|]+(?:\|[^>]+)?>|[\w.+-]+@[\w.-]+\.[a-z]{2,})/im;
const NAME_EMAIL_RE = /[\w .'()-]{2,80}\s*-\s*[\w.+-]+@[\w.-]+\.[a-z]{2,}/i;
const EMAIL_FLAGGED_RE =
  /(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|mailto:[^>|]+)[^.\n]{0,60}\.\s*Flagged(?:\s+for|\s+twice|\s+multiple)/i;
const NAME_FLAGGED_RE =
  /[\w '().-]{2,60}\.\s*Flagged(?:\s+for|\s+twice|\s+multiple)/i;
const POD_MEMBER_RE = /someone in my pod,\s*[\w .'-]{3,60}/i;
const WARNED_FOR_WORKER_RE =
  /warned for (?:duplicating|ignoring|suspected|potential|blatant)/i;
const WORKER_INVESTIGATION_RE =
  /(?:look into|check on).{0,80}(?:this person|hours|billing|offboarding of)/i;

function threadRootMessage(
  messages: OffboardingSlackChannelMessage[],
): OffboardingSlackChannelMessage | null {
  if (messages.length === 0) return null;
  return (
    messages.find((msg) => msg.tsRaw === (msg.threadTs?.trim() || msg.tsRaw)) ??
    messages[0] ??
    null
  );
}

function threadCombinedText(messages: OffboardingSlackChannelMessage[]): string {
  return messages
    .map((msg) => msg.text.trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * True when a Slack thread is about reviewing a specific worker/expert,
 * as opposed to channel process, tooling, or org discussion.
 */
export function isOffboardingWorkerReviewThread(
  messages: OffboardingSlackChannelMessage[],
): boolean {
  if (messages.length === 0) return false;

  const root = threadRootMessage(messages);
  const rootText = root?.text ?? "";
  const combined = threadCombinedText(messages);

  if (FLEET_EXPERT_URL_RE.test(combined)) return true;
  if (WRITER_QUALITY_ALERT_RE.test(combined)) return true;
  if (COMBINED_REPORT_RE.test(combined)) return true;
  if (FORWARDED_CONCERN_RE.test(combined)) return true;
  if (NAME_EMAIL_ROOT_RE.test(rootText)) return true;
  if (NAME_EMAIL_RE.test(rootText)) return true;
  if (EMAIL_FLAGGED_RE.test(combined)) return true;
  if (NAME_FLAGGED_RE.test(combined)) return true;
  if (POD_MEMBER_RE.test(combined)) return true;
  if (WARNED_FOR_WORKER_RE.test(combined)) return true;
  if (WORKER_INVESTIGATION_RE.test(combined)) return true;

  return false;
}

export function filterOffboardingWorkerReviewThreads(
  messages: OffboardingSlackChannelMessage[],
  rootTsList: string[],
): {
  workerReviewRootTs: string[];
  excludedOrgDiscussionCount: number;
} {
  const workerReviewRootTs: string[] = [];
  let excludedOrgDiscussionCount = 0;

  for (const rootTs of rootTsList) {
    const threadMessages = messages.filter(
      (msg) => (msg.threadTs?.trim() || msg.tsRaw) === rootTs,
    );
    if (isOffboardingWorkerReviewThread(threadMessages)) {
      workerReviewRootTs.push(rootTs);
    } else {
      excludedOrgDiscussionCount += 1;
    }
  }

  return { workerReviewRootTs, excludedOrgDiscussionCount };
}
