"use server";

import { PodMemberRole } from "@/generated/prisma/enums";
import { runPodCoachingInsightGeneration } from "@/lib/mentorship-pod-coaching-run";
import { runCrossPodAnalysisGeneration } from "@/lib/mentorship-cross-pod-run";
import { prisma } from "@/lib/prisma";
import { normalizeCanonicalUserKeyString } from "@/lib/users-directory-keys";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

const MAX_ADDITIONAL_CONTEXT = 8000;

export async function createPodAction(formData: FormData) {
  const name = String(formData.get("name") ?? "").trim();
  if (!name) return;
  const descriptionRaw = String(formData.get("description") ?? "").trim();
  await prisma.mentorshipPod.create({
    data: {
      name,
      description: descriptionRaw ? descriptionRaw : null,
    },
  });
  revalidatePath("/mentorship");
}

export async function deletePodAction(formData: FormData) {
  const id = String(formData.get("podId") ?? "").trim();
  if (!id) return;
  await prisma.mentorshipPod.delete({ where: { id } });
  revalidatePath("/mentorship");
}

export async function deletePodFromDetailAction(formData: FormData) {
  const id = String(formData.get("podId") ?? "").trim();
  if (!id) return;
  await prisma.mentorshipPod.delete({ where: { id } });
  revalidatePath("/mentorship");
  redirect("/mentorship");
}

export async function updatePodAction(formData: FormData) {
  const podId = String(formData.get("podId") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  if (!podId || !name) return;
  const descriptionRaw = String(formData.get("description") ?? "").trim();
  await prisma.mentorshipPod.update({
    where: { id: podId },
    data: {
      name,
      description: descriptionRaw ? descriptionRaw : null,
    },
  });
  revalidatePath("/mentorship");
  revalidatePath(`/mentorship/${podId}`);
}

export async function upsertPodMemberAction(formData: FormData) {
  const podId = String(formData.get("podId") ?? "").trim();
  const rawKey = String(formData.get("userKey") ?? "").trim();
  const userKey = normalizeCanonicalUserKeyString(rawKey);
  const roleRaw = String(formData.get("role") ?? "").trim().toUpperCase();
  if (!podId || userKey === "unknown" || !rawKey) return;
  const role =
    roleRaw === "MENTEE"
      ? PodMemberRole.MENTEE
      : roleRaw === "MENTOR"
        ? PodMemberRole.MENTOR
        : null;
  if (!role) return;

  await prisma.podMembership.upsert({
    where: {
      podId_userKey: { podId, userKey },
    },
    create: { podId, userKey, role },
    update: { role },
  });
  revalidatePath("/mentorship");
  revalidatePath(`/mentorship/${podId}`);
}

export async function setPodMemberRoleAction(formData: FormData) {
  const membershipId = String(formData.get("membershipId") ?? "").trim();
  const podId = String(formData.get("podId") ?? "").trim();
  const roleRaw = String(formData.get("role") ?? "").trim().toUpperCase();
  if (!membershipId || !podId) return;
  const role =
    roleRaw === "MENTEE"
      ? PodMemberRole.MENTEE
      : roleRaw === "MENTOR"
        ? PodMemberRole.MENTOR
        : null;
  if (!role) return;

  const updated = await prisma.podMembership.updateMany({
    where: { id: membershipId, podId },
    data: { role },
  });
  if (updated.count === 0) return;

  revalidatePath("/mentorship");
  revalidatePath(`/mentorship/${podId}`);
}

export async function removePodMemberAction(formData: FormData) {
  const membershipId = String(formData.get("membershipId") ?? "").trim();
  const podId = String(formData.get("podId") ?? "").trim();
  if (!membershipId || !podId) return;
  await prisma.podMembership.delete({ where: { id: membershipId } });
  revalidatePath("/mentorship");
  revalidatePath(`/mentorship/${podId}`);
}

export async function generateCrossPodAnalysisAction(formData: FormData) {
  const additionalRaw = String(formData.get("additionalContext") ?? "").trim();
  const additionalContext =
    additionalRaw.length > 0
      ? additionalRaw.slice(0, MAX_ADDITIONAL_CONTEXT)
      : undefined;

  try {
    await runCrossPodAnalysisGeneration(prisma, { additionalContext });
    revalidatePath("/mentorship");
    redirect("/mentorship");
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : "Cross-pod analysis failed unexpectedly.";
    redirect(`/mentorship?crossPodError=${encodeURIComponent(msg)}`);
  }
}

export async function generatePodCoachingAction(formData: FormData) {
  const podId = String(formData.get("podId") ?? "").trim();
  if (!podId) return;

  const additionalRaw = String(formData.get("additionalContext") ?? "").trim();
  const additionalContext =
    additionalRaw.length > 0
      ? additionalRaw.slice(0, MAX_ADDITIONAL_CONTEXT)
      : undefined;

  try {
    await runPodCoachingInsightGeneration(prisma, podId, { additionalContext });
    revalidatePath(`/mentorship/${podId}`);
    redirect(`/mentorship/${podId}`);
  } catch (e) {
    const msg =
      e instanceof Error ? e.message : "Pod coaching analysis failed unexpectedly.";
    redirect(
      `/mentorship/${podId}?coachingError=${encodeURIComponent(msg)}`,
    );
  }
}
