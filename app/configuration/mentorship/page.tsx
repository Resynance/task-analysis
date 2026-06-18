import Link from "next/link";
import { MentorshipSettingsForm } from "@/components/mentorship-settings-form";
import { getMentorshipSettings } from "@/lib/mentorship-settings";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

export default async function MentorshipConfigurationPage() {
  const settings = await getMentorshipSettings(prisma);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 px-5 py-14">
      <nav className="text-sm text-zinc-500">
        <Link href="/configuration" className="hover:text-amber-200/90">
          Configuration
        </Link>
        <span className="mx-2 text-zinc-700">/</span>
        <span className="text-zinc-400">Mentorship</span>
      </nav>

      <header className="border-b border-zinc-800/80 pb-8">
        <p className="font-[family-name:var(--font-mono)] text-xs uppercase tracking-[0.25em] text-zinc-500">
          Coaching
        </p>
        <h1 className="mt-2 font-[family-name:var(--font-display)] text-3xl font-semibold tracking-tight text-zinc-50">
          Mentorship settings
        </h1>
        <p className="mt-3 text-zinc-400">
          Optional Fleet profile lookups for pod members stored as raw user ids.
        </p>
      </header>

      <MentorshipSettingsForm
        initialAutoResolveFleetDisplayNames={settings.autoResolveFleetDisplayNames}
      />
    </div>
  );
}
