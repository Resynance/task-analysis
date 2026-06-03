"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useTransition, type DragEvent } from "react";
import {
  removePodMemberAction,
  setPodMemberRoleAction,
} from "@/app/mentorship/actions";
import {
  groupPodMembersByJoinBucket,
  POD_MEMBER_JOIN_GROUPS,
  type PodMemberJoinBucket,
  type PodMemberJoinMeta,
} from "@/lib/mentorship-pod-member-join-ui";
import { compareByLastName } from "@/lib/person-name-sort";
import { encodeUserKeyForPath } from "@/lib/users-directory-keys";

export type PodMemberCard = {
  membershipId: string;
  userKey: string;
  displayName: string;
  role: "MENTOR" | "MENTEE";
} & PodMemberJoinMeta;

type Role = PodMemberCard["role"];

const ROLE_LABEL: Record<Role, string> = {
  MENTOR: "Mentor",
  MENTEE: "Mentee",
};

const JOIN_BUCKET_CARD_CLASS: Record<PodMemberJoinBucket, string> = {
  last_7_days:
    "border-emerald-800/70 bg-emerald-950/25 ring-1 ring-emerald-900/40",
  last_8_to_14_days:
    "border-sky-800/70 bg-sky-950/25 ring-1 ring-sky-900/35",
  earlier: "border-zinc-800/80 bg-zinc-950/40",
  unknown: "border-zinc-800/70 bg-zinc-950/30 border-dashed",
};

const JOIN_BUCKET_BADGE_CLASS: Record<PodMemberJoinBucket, string> = {
  last_7_days: "border-emerald-800/60 bg-emerald-950/50 text-emerald-200/90",
  last_8_to_14_days: "border-sky-800/60 bg-sky-950/50 text-sky-200/90",
  earlier: "border-zinc-700/80 bg-zinc-900/60 text-zinc-400",
  unknown: "border-zinc-700/60 bg-zinc-900/50 text-zinc-500",
};

function memberForLastNameSort(member: PodMemberCard) {
  const email = member.userKey.startsWith("email:")
    ? member.userKey.slice("email:".length)
    : member.displayName;
  return { displayName: member.displayName, email };
}

function sortMembersByLastName(members: PodMemberCard[]): PodMemberCard[] {
  return [...members].sort((a, b) =>
    compareByLastName(memberForLastNameSort(a), memberForLastNameSort(b)),
  );
}

function formatJoinBadge(member: PodMemberCard): string | null {
  if (member.daysSinceJoin != null) {
    const days = member.daysSinceJoin;
    return days === 0 ? "Joined today" : days === 1 ? "Joined 1d ago" : `Joined ${days}d ago`;
  }
  if (member.dateJoinedLabel) return `Joined ${member.dateJoinedLabel}`;
  return null;
}

function MemberCard(props: {
  member: PodMemberCard;
  pending: boolean;
  isDragging: boolean;
  onDragStart: (member: PodMemberCard) => void;
  onDragEnd: () => void;
  onMoveRole: (member: PodMemberCard, role: Role) => void;
  onRemove: (member: PodMemberCard) => void;
}) {
  const { member, pending, isDragging } = props;
  const otherRole: Role = member.role === "MENTOR" ? "MENTEE" : "MENTOR";
  const joinBadge = formatJoinBadge(member);

  return (
    <li
      draggable={!pending}
      onDragStart={(e) => {
        e.dataTransfer.setData("text/membership-id", member.membershipId);
        e.dataTransfer.setData("text/role", member.role);
        e.dataTransfer.effectAllowed = "move";
        props.onDragStart(member);
      }}
      onDragEnd={props.onDragEnd}
      className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 transition ${
        JOIN_BUCKET_CARD_CLASS[member.joinBucket]
      } ${
        isDragging ? "opacity-50" : "hover:border-zinc-600"
      } ${pending ? "pointer-events-none opacity-60" : "cursor-grab active:cursor-grabbing"}`}
      aria-grabbed={isDragging}
    >
      <Link
        href={`/users/${encodeUserKeyForPath(member.userKey)}`}
        className="min-w-0 flex-1 truncate text-sm text-amber-200/90 hover:underline"
        draggable={false}
        onClick={(e) => {
          if (isDragging) e.preventDefault();
        }}
      >
        <span className="flex flex-wrap items-center gap-2">
          <span className="truncate font-medium">{member.displayName}</span>
          {joinBadge ? (
            <span
              className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-medium ${JOIN_BUCKET_BADGE_CLASS[member.joinBucket]}`}
            >
              {joinBadge}
            </span>
          ) : null}
        </span>
        <span className="block truncate text-[11px] text-zinc-600">
          {member.userKey}
        </span>
      </Link>
      <MemberActions
        member={member}
        pending={pending}
        otherRole={otherRole}
        onMoveRole={props.onMoveRole}
        onRemove={props.onRemove}
      />
    </li>
  );
}

function MemberActions(props: {
  member: PodMemberCard;
  pending: boolean;
  otherRole: Role;
  onMoveRole: (member: PodMemberCard, role: Role) => void;
  onRemove: (member: PodMemberCard) => void;
}) {
  const { member, pending, otherRole } = props;
  return (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        title={`Move to ${ROLE_LABEL[otherRole]}s`}
        disabled={pending}
        onClick={() => props.onMoveRole(member, otherRole)}
        className="rounded px-2 py-1 text-[11px] text-zinc-500 transition hover:bg-zinc-800 hover:text-amber-200/90 disabled:opacity-50"
      >
        → {ROLE_LABEL[otherRole]}
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => props.onRemove(member)}
        className="rounded px-2 py-1 text-[11px] text-zinc-500 transition hover:bg-rose-950/50 hover:text-rose-300 disabled:opacity-50"
      >
        Remove
      </button>
    </div>
  );
}

function JoinGroupSection(props: {
  title: string;
  description: string;
  members: PodMemberCard[];
  pending: boolean;
  draggingId: string | null;
  onDragStart: (member: PodMemberCard) => void;
  onDragEnd: () => void;
  onMoveRole: (member: PodMemberCard, role: Role) => void;
  onRemove: (member: PodMemberCard) => void;
}) {
  if (props.members.length === 0) return null;

  return (
    <div className="flex flex-col gap-2">
      <div>
        <h4 className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
          {props.title}
          <span className="ml-1.5 font-[family-name:var(--font-mono)] tabular-nums text-zinc-600">
            ({props.members.length})
          </span>
        </h4>
        <p className="mt-0.5 text-[11px] leading-relaxed text-zinc-600">
          {props.description}
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {props.members.map((m) => (
          <MemberCard
            key={m.membershipId}
            member={m}
            pending={props.pending}
            isDragging={props.draggingId === m.membershipId}
            onDragStart={props.onDragStart}
            onDragEnd={props.onDragEnd}
            onMoveRole={props.onMoveRole}
            onRemove={props.onRemove}
          />
        ))}
      </ul>
    </div>
  );
}

function RoleColumn(props: {
  role: Role;
  dropId: string;
  title: string;
  members: PodMemberCard[];
  pending: boolean;
  draggingId: string | null;
  isDropTarget: boolean;
  onDragStart: (member: PodMemberCard) => void;
  onDragEnd: () => void;
  onMoveRole: (member: PodMemberCard, role: Role) => void;
  onRemove: (member: PodMemberCard) => void;
  onDragOver: (e: DragEvent, role: Role) => void;
  onDragLeave: () => void;
  onDrop: (e: DragEvent, role: Role) => void;
}) {
  const grouped = useMemo(
    () => groupPodMembersByJoinBucket(sortMembersByLastName(props.members)),
    [props.members],
  );

  return (
    <div
      id={props.dropId}
      onDragOver={(e) => props.onDragOver(e, props.role)}
      onDragLeave={props.onDragLeave}
      onDrop={(e) => props.onDrop(e, props.role)}
      className={`rounded-2xl border p-5 transition ${
        props.isDropTarget
          ? "border-amber-600/70 bg-amber-950/20 ring-1 ring-amber-700/40"
          : "border-zinc-800/90 bg-zinc-900/35"
      }`}
    >
      <h3 className="text-sm font-medium uppercase tracking-wide text-zinc-500">
        {props.title} ({props.members.length})
      </h3>
      {props.members.length === 0 ? (
        <p className="mt-3 text-sm text-zinc-600">
          {props.role === "MENTOR"
            ? "No mentors yet. Drop someone here or add a member."
            : "No mentees yet. Drop someone here or add a member."}
        </p>
      ) : (
        <MemberListByJoinGroup
          grouped={grouped}
          pending={props.pending}
          draggingId={props.draggingId}
          onDragStart={props.onDragStart}
          onDragEnd={props.onDragEnd}
          onMoveRole={props.onMoveRole}
          onRemove={props.onRemove}
        />
      )}
    </div>
  );
}

function MemberListByJoinGroup(props: {
  grouped: Map<PodMemberJoinBucket, PodMemberCard[]>;
  pending: boolean;
  draggingId: string | null;
  onDragStart: (member: PodMemberCard) => void;
  onDragEnd: () => void;
  onMoveRole: (member: PodMemberCard, role: Role) => void;
  onRemove: (member: PodMemberCard) => void;
}) {
  return (
    <div className="mt-4 flex flex-col gap-5">
      {POD_MEMBER_JOIN_GROUPS.map((group) => (
        <JoinGroupSection
          key={group.bucket}
          title={group.title}
          description={group.description}
          members={props.grouped.get(group.bucket) ?? []}
          pending={props.pending}
          draggingId={props.draggingId}
          onDragStart={props.onDragStart}
          onDragEnd={props.onDragEnd}
          onMoveRole={props.onMoveRole}
          onRemove={props.onRemove}
        />
      ))}
    </div>
  );
}

export function MentorshipPodMembersBoard(props: {
  podId: string;
  members: PodMemberCard[];
  joinDatesFileExists?: boolean;
  joinDatesRelativePath?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<Role | null>(null);

  const mentors = useMemo(
    () => props.members.filter((m) => m.role === "MENTOR"),
    [props.members],
  );
  const mentees = useMemo(
    () => props.members.filter((m) => m.role === "MENTEE"),
    [props.members],
  );

  const saveRole = useCallback(
    (membershipId: string, role: Role) => {
      const fd = new FormData();
      fd.set("membershipId", membershipId);
      fd.set("podId", props.podId);
      fd.set("role", role);
      startTransition(async () => {
        await setPodMemberRoleAction(fd);
        router.refresh();
      });
    },
    [props.podId, router],
  );

  const removeMember = useCallback(
    (member: PodMemberCard) => {
      const fd = new FormData();
      fd.set("membershipId", member.membershipId);
      fd.set("podId", props.podId);
      startTransition(async () => {
        await removePodMemberAction(fd);
        router.refresh();
      });
    },
    [props.podId, router],
  );

  const handleDragOver = useCallback((e: DragEvent, role: Role) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDropTarget(role);
  }, []);

  const handleDrop = useCallback(
    (e: DragEvent, targetRole: Role) => {
      e.preventDefault();
      setDropTarget(null);
      setDraggingId(null);
      const membershipId = e.dataTransfer.getData("text/membership-id");
      const fromRole = e.dataTransfer.getData("text/role") as Role;
      if (!membershipId || fromRole === targetRole) return;
      saveRole(membershipId, targetRole);
    },
    [saveRole],
  );

  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-zinc-500">
        Members are grouped by Fleet join date (last 7 days, 8–14 days, then
        established). Drag between columns to change role, or use the arrow on
        each card.
      </p>
      {props.joinDatesFileExists === false && props.joinDatesRelativePath ? (
        <p className="rounded-lg border border-amber-900/50 bg-amber-950/25 px-3 py-2 text-sm text-amber-100/85">
          Join-date grouping needs{" "}
          <code className="font-mono text-xs text-amber-200/90">
            {props.joinDatesRelativePath}
          </code>
          . Run the Fleet users export to enable highlights.
        </p>
      ) : null}
      {pending ? (
        <p className="text-xs text-amber-200/70" aria-live="polite">
          Saving…
        </p>
      ) : null}
      <div className="grid gap-6 lg:grid-cols-2">
        <RoleColumn
          role="MENTOR"
          dropId="mentor-drop"
          title="Mentors"
          members={mentors}
          pending={pending}
          draggingId={draggingId}
          isDropTarget={dropTarget === "MENTOR"}
          onDragStart={(m) => setDraggingId(m.membershipId)}
          onDragEnd={() => {
            setDraggingId(null);
            setDropTarget(null);
          }}
          onMoveRole={(m, role) => saveRole(m.membershipId, role)}
          onRemove={removeMember}
          onDragOver={handleDragOver}
          onDragLeave={() => setDropTarget(null)}
          onDrop={handleDrop}
        />
        <RoleColumn
          role="MENTEE"
          dropId="mentee-drop"
          title="Mentees"
          members={mentees}
          pending={pending}
          draggingId={draggingId}
          isDropTarget={dropTarget === "MENTEE"}
          onDragStart={(m) => setDraggingId(m.membershipId)}
          onDragEnd={() => {
            setDraggingId(null);
            setDropTarget(null);
          }}
          onMoveRole={(m, role) => saveRole(m.membershipId, role)}
          onRemove={removeMember}
          onDragOver={handleDragOver}
          onDragLeave={() => setDropTarget(null)}
          onDrop={handleDrop}
        />
      </div>
    </section>
  );
}
