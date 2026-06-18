import { importCoreTeamShortlist } from "@/lib/core-team-applications-shortlist";

function readArg(flag: string): string | null {
  const index = process.argv.indexOf(flag);
  if (index < 0) return null;
  return process.argv[index + 1]?.trim() || null;
}

async function main(): Promise<void> {
  const csvPath = readArg("--csv");
  const result = await importCoreTeamShortlist({
    csvPath,
    syncApplicants: true,
  });

  console.log(`Imported ${result.entryCount} shortlist entries from ${result.sourceCsvPath}`);
  console.log(
    `Applicants: ${result.applicantsAdded} added, ${result.applicantsAlreadyListed} already listed`,
  );
  if (result.unmatchedEmails.length > 0) {
    console.log(`Unmatched emails (${result.unmatchedEmails.length}):`);
    for (const email of result.unmatchedEmails) {
      console.log(`  - ${email}`);
    }
  }
  console.log(`Saved entries to ${result.entriesFilePath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
