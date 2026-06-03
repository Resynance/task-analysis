import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getLlmEnvDefaults } from "@/lib/env";
import {
  isPlausibleOpenRouterApiKey,
  normalizeApiKeyInput,
} from "@/lib/llm-api-key";
import { resolveLlmConfig } from "@/lib/llm-config";
import type { LlmProviderId } from "@/lib/llm-config";

const SETTINGS_ID = "default";

const providerEnum = z.enum(["openrouter", "lmstudio", "remote_api"]);

function parseFormProvider(raw: string | null | undefined): LlmProviderId {
  const p = providerEnum.safeParse(raw);
  return p.success ? p.data : "openrouter";
}

export async function GET() {
  try {
    const cfg = await resolveLlmConfig(prisma);
    const env = getLlmEnvDefaults();
    const row = await prisma.llmSettings.findUnique({
      where: { id: SETTINGS_ID },
    });
    const safeDefaults = {
      provider: env.provider,
      openrouterBaseUrl: env.openrouterBaseUrl,
      openrouterModel: env.openrouterModel,
      lmstudioBaseUrl: env.lmstudioBaseUrl,
      lmstudioModel: env.lmstudioModel,
      lmstudioConcurrency: env.lmstudioConcurrency,
      openrouterConcurrency: env.openrouterConcurrency,
      remoteApiBaseUrl: env.remoteApiBaseUrl,
      remoteApiModel: env.remoteApiModel,
      openrouterHttpReferer: env.openrouterHttpReferer,
      openrouterAppTitle: env.openrouterAppTitle,
    };
    return NextResponse.json({
      effective: {
        provider: cfg.provider,
        openrouterBaseUrl: cfg.openrouterBaseUrl,
        openrouterModel: cfg.openrouterModel,
        lmstudioBaseUrl: cfg.lmstudioBaseUrl,
        lmstudioModel: cfg.lmstudioModel,
        lmstudioConcurrency: cfg.lmstudioConcurrency,
        openrouterConcurrency: cfg.openrouterConcurrency,
        remoteApiBaseUrl: cfg.remoteApiBaseUrl,
        remoteApiModel: cfg.remoteApiModel,
        hasOpenrouterApiKey: Boolean(cfg.openrouterApiKey),
        openrouterApiKeySource: cfg.openrouterApiKeySource,
        hasRemoteApiKey: Boolean(cfg.remoteApiKey),
        remoteApiKeySource: cfg.remoteApiKeySource,
      },
      defaults: safeDefaults,
      form: {
        provider: parseFormProvider(row?.provider ?? env.provider),
        openrouterBaseUrl: row?.openrouterBaseUrl ?? "",
        openrouterModel: row?.openrouterModel ?? "",
        lmstudioBaseUrl: row?.lmstudioBaseUrl ?? "",
        lmstudioModel: row?.lmstudioModel ?? "",
        lmstudioConcurrency:
          row?.lmstudioConcurrency != null
            ? String(row.lmstudioConcurrency)
            : "",
        openrouterConcurrency:
          row?.openrouterConcurrency != null
            ? String(row.openrouterConcurrency)
            : "",
        remoteApiBaseUrl: row?.remoteApiBaseUrl ?? "",
        remoteApiModel: row?.remoteApiModel ?? "",
        openrouterHttpReferer: row?.openrouterHttpReferer ?? "",
        openrouterAppTitle: row?.openrouterAppTitle ?? "",
        openrouterApiKeyStored: Boolean(row?.openrouterApiKey?.trim()),
        remoteApiKeyStored: Boolean(row?.remoteApiKey?.trim()),
      },
      envHasOpenrouterKey: Boolean(env.openrouterApiKey),
      envHasRemoteApiKey: Boolean(env.remoteApiKey),
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Failed to load settings" },
      { status: 500 },
    );
  }
}

const patchSchema = z.object({
  provider: providerEnum.optional(),
  openrouterBaseUrl: z.union([z.string().url(), z.literal("")]).optional(),
  openrouterModel: z.union([z.string().min(1), z.literal("")]).optional(),
  lmstudioBaseUrl: z.union([z.string().url(), z.literal("")]).optional(),
  lmstudioModel: z.union([z.string().min(1), z.literal("")]).optional(),
  lmstudioConcurrency: z
    .union([
      z.coerce.number().int().min(1).max(32),
      z.literal(""),
      z.literal(null),
    ])
    .optional(),
  openrouterConcurrency: z
    .union([
      z.coerce.number().int().min(1).max(32),
      z.literal(""),
      z.literal(null),
    ])
    .optional(),
  remoteApiBaseUrl: z.union([z.string().url(), z.literal("")]).optional(),
  remoteApiModel: z.union([z.string().min(1), z.literal("")]).optional(),
  openrouterHttpReferer: z.union([z.string(), z.literal("")]).optional(),
  openrouterAppTitle: z.union([z.string(), z.literal("")]).optional(),
  /** Pass empty string to clear the stored key and use the environment variable. */
  openrouterApiKey: z.string().optional(),
  remoteApiKey: z.string().optional(),
});

function toNull(s: string | undefined): string | null | undefined {
  if (s === undefined) return undefined;
  return s === "" ? null : s;
}

export async function PATCH(request: Request) {
  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.flatten().fieldErrors },
      { status: 400 },
    );
  }

  await resolveLlmConfig(prisma);

  const d = parsed.data;
  const data: Record<string, unknown> = {};

  if (d.provider !== undefined) data.provider = d.provider;
  if (d.openrouterBaseUrl !== undefined) {
    data.openrouterBaseUrl = toNull(d.openrouterBaseUrl);
  }
  if (d.openrouterModel !== undefined) {
    data.openrouterModel = toNull(d.openrouterModel);
  }
  if (d.lmstudioBaseUrl !== undefined) {
    data.lmstudioBaseUrl = toNull(d.lmstudioBaseUrl);
  }
  if (d.lmstudioModel !== undefined) {
    data.lmstudioModel = toNull(d.lmstudioModel);
  }
  if (d.lmstudioConcurrency !== undefined) {
    data.lmstudioConcurrency =
      d.lmstudioConcurrency === "" || d.lmstudioConcurrency === null
        ? null
        : d.lmstudioConcurrency;
  }
  if (d.openrouterConcurrency !== undefined) {
    data.openrouterConcurrency =
      d.openrouterConcurrency === "" || d.openrouterConcurrency === null
        ? null
        : d.openrouterConcurrency;
  }
  if (d.remoteApiBaseUrl !== undefined) {
    data.remoteApiBaseUrl = toNull(d.remoteApiBaseUrl);
  }
  if (d.remoteApiModel !== undefined) {
    data.remoteApiModel = toNull(d.remoteApiModel);
  }
  if (d.openrouterHttpReferer !== undefined) {
    data.openrouterHttpReferer = toNull(d.openrouterHttpReferer);
  }
  if (d.openrouterAppTitle !== undefined) {
    data.openrouterAppTitle = toNull(d.openrouterAppTitle);
  }
  if (d.openrouterApiKey !== undefined) {
    if (d.openrouterApiKey === "") {
      data.openrouterApiKey = null;
    } else {
      const key = normalizeApiKeyInput(d.openrouterApiKey);
      if (!isPlausibleOpenRouterApiKey(key)) {
        return NextResponse.json(
          {
            error:
              "OpenRouter API key must be a short ASCII string starting with sk-or- or sk- (not an error log or stack trace).",
          },
          { status: 400 },
        );
      }
      data.openrouterApiKey = key;
    }
  }
  if (d.remoteApiKey !== undefined) {
    if (d.remoteApiKey === "") {
      data.remoteApiKey = null;
    } else {
      const key = normalizeApiKeyInput(d.remoteApiKey);
      if (!/^[\x20-\x7E]+$/.test(key) || key.length > 512) {
        return NextResponse.json(
          {
            error:
              "Remote API key must be plain ASCII only (not an error log or stack trace).",
          },
          { status: 400 },
        );
      }
      data.remoteApiKey = key;
    }
  }

  if (Object.keys(data).length > 0) {
    await prisma.llmSettings.update({
      where: { id: SETTINGS_ID },
      data,
    });
  }

  const cfg = await resolveLlmConfig(prisma);
  return NextResponse.json({
    ok: true,
    hasOpenrouterApiKey: Boolean(cfg.openrouterApiKey),
    openrouterApiKeySource: cfg.openrouterApiKeySource,
    hasRemoteApiKey: Boolean(cfg.remoteApiKey),
    remoteApiKeySource: cfg.remoteApiKeySource,
  });
}
