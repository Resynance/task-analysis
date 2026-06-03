/**
 * Import an OpenClaw world JSON file into the database without going through the UI.
 *
 * Usage:
 *   npx tsx tooling/import-openclaw-world-from-json.ts <path-to.json> [--name "Nina Patel"] [--replace]
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { normalizeOpenclawWorldBodyInput } from "../lib/openclaw-world-body";
import { prisma } from "../lib/prisma";

function parseArgs(argv: string[]) {
  const positional: string[] = [];
  let name = "Nina Patel";
  let replace = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--name" && argv[i + 1]) {
      name = argv[++i]!;
    } else if (arg === "--replace") {
      replace = true;
    } else if (!arg.startsWith("-")) {
      positional.push(arg);
    }
  }

  const jsonPath = positional[0];
  if (!jsonPath) {
    throw new Error(
      "Usage: npx tsx tooling/import-openclaw-world-from-json.ts <path-to.json> [--name \"World name\"] [--replace]",
    );
  }

  return { jsonPath: resolve(jsonPath), name: name.trim(), replace };
}

async function main() {
  const { jsonPath, name, replace } = parseArgs(process.argv.slice(2));

  console.log(`Reading ${jsonPath}…`);
  const rawText = readFileSync(jsonPath, "utf8");
  const bytes = Buffer.byteLength(rawText, "utf8");
  console.log(`  ${(bytes / 1024 / 1024).toFixed(2)} MB on disk`);

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch (e) {
    throw new Error(
      `Invalid JSON: ${e instanceof Error ? e.message : String(e)}`,
    );
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error("Top-level JSON must be an object.");
  }

  const normalized = normalizeOpenclawWorldBodyInput({
    body: parsed,
    bodyFormat: "json",
  });

  const bodyBytes = Buffer.byteLength(normalized.body, "utf8");
  console.log(
    `Normalized body: ${(bodyBytes / 1024 / 1024).toFixed(2)} MB (${normalized.bodyFormat})`,
  );

  const existing = await prisma.openclawWorld.findFirst({
    where: { name },
    select: { id: true, name: true, updatedAt: true },
  });

  if (existing && !replace) {
    console.error(
      `World "${name}" already exists (id=${existing.id}, updated=${existing.updatedAt.toISOString()}).`,
    );
    console.error("Pass --replace to overwrite the body.");
    process.exitCode = 1;
    return;
  }

  if (existing && replace) {
    const row = await prisma.openclawWorld.update({
      where: { id: existing.id },
      data: {
        body: normalized.body,
        bodyFormat: normalized.bodyFormat,
      },
      select: { id: true, name: true, bodyFormat: true, updatedAt: true },
    });
    console.log(`Updated world "${row.name}" (id=${row.id})`);
    return;
  }

  const row = await prisma.openclawWorld.create({
    data: {
      name,
      body: normalized.body,
      bodyFormat: normalized.bodyFormat,
    },
    select: { id: true, name: true, bodyFormat: true, updatedAt: true },
  });
  console.log(`Created world "${row.name}" (id=${row.id})`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
