#!/usr/bin/env npx tsx
/**
 * Archive #writer-quality-alerts into writer-quality-analysis/slackdump-archive/.
 *
 *   npm run writer-quality-analysis:fetch
 */
import {
  defaultWriterQualityAnalysisSqlitePath,
  fetchWriterQualityAlertsArchive,
  resolveWriterQualityAlertsChannelFromSlack,
} from "@/lib/writer-quality-analysis-slackdump";
import { WRITER_QUALITY_ALERTS_CHANNEL_NAME } from "@/lib/writer-quality-analysis-channel";

async function main() {
  const ch = resolveWriterQualityAlertsChannelFromSlack();
  console.log(`Channel: #${ch.name} (${ch.id})`);
  const sqlitePath = await fetchWriterQualityAlertsArchive({
    onProgress: (label) => console.log(label),
  });
  console.log(`Wrote: ${sqlitePath}`);
  console.log(`Default path: ${defaultWriterQualityAnalysisSqlitePath()}`);
  console.log(
    `\nOpen /special-projects/writer-quality-analysis after import completes.`,
  );
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
