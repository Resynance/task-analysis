import {
  toFleetSyncTargetForPod,
  type MentorshipPodFleetSyncMember,
} from "@/lib/mentorship-pod-fleet-sync";
import { MentorshipFleetDataSyncPanel } from "@/components/mentorship-fleet-data-sync-panel";

type Props = {
  podName: string;
  members: MentorshipPodFleetSyncMember[];
};

export function MentorshipPodFleetDataSync({ podName, members }: Props) {
  const targets = members.map((member) => toFleetSyncTargetForPod(member, podName));

  return (
    <MentorshipFleetDataSyncPanel
      targets={targets}
      subtitle="Optional — pull tasks and QA feedback from Fleet for every pod member"
      buttonLabel="Sync tasks & feedback for all members"
      runningLabel="Syncing pod members…"
    />
  );
}
