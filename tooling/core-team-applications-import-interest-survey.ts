import { importCoreTeamInterestApplicationSurvey } from "@/lib/core-team-applications-interest-survey";

function readArg(flag: string): string | null {
  const index = process.argv.indexOf(flag);
  if (index < 0) return null;
  return process.argv[index + 1]?.trim() || null;
}

async function main(): Promise<void> {
  const csvPath = readArg("--csv");
  const result = await importCoreTeamInterestApplicationSurvey({
    csvPath,
    syncApplicants: true,
  });

  console.log(`Imported ${result.responseCount} survey responses from ${result.sourceCsvPath}`);
  console.log(
    `Applicants: ${result.applicantsAdded} added, ${result.applicantsAlreadyListed} already listed`,
  );
  if (result.unmatchedEmails.length > 0) {
    console.log(`Unmatched emails (${result.unmatchedEmails.length}):`);
    for (const email of result.unmatchedEmails) {
      console.log(`  - ${email}`);
    }
  }
  console.log(`Saved responses to ${result.responsesFilePath}`);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
