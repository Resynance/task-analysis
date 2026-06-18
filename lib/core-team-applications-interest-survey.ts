import { existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  appendCoreTeamApplicantRecord,
  loadCoreTeamApplicantRecords,
} from "@/lib/core-team-applications-applicants";
import type {
  CoreTeamInterestSurveyAnswer,
  CoreTeamInterestSurveyImportResult,
  CoreTeamInterestSurveyResponse,
} from "@/lib/core-team-applications-interest-survey-types";
import { parseCsvToRows } from "@/lib/dataset/csv-rfc4180";
import { loadUserLookupProfiles } from "@/lib/users-lookup";

const RESPONSES_RELATIVE = "projects/core-team-applications/interest-application-responses.json";
const CSV_RELATIVE = "projects/core-team-applications/interest-application.csv";

const META_HEADERS = new Set([
  "Timestamp",
  "Username",
  "Total score",
  "Full Name",
  "Email Address",
]);

type InterestSurveyResponsesFile = {
  updatedAtIso: string;
  sourceCsvPath: string | null;
  responses: CoreTeamInterestSurveyResponse[];
};

function normalizeEmail(value: string | null | undefined): string | null {
  const email = value?.trim().toLowerCase();
  return email && email.includes("@") ? email : null;
}

function cell(row: string[], index: number): string {
  return index >= 0 && index < row.length ? row[index]!.trim() : "";
}

function parseQuestionBlocks(header: string[]): Array<{
  question: string;
  answerIdx: number;
  scoreIdx: number;
  feedbackIdx: number;
}> {
  const blocks: Array<{
    question: string;
    answerIdx: number;
    scoreIdx: number;
    feedbackIdx: number;
  }> = [];

  for (let i = 0; i < header.length; i++) {
    const question = header[i]!.trim();
    if (!question || META_HEADERS.has(question)) continue;
    if (question.endsWith(" [Score]") || question.endsWith(" [Feedback]")) continue;

    blocks.push({
      question,
      answerIdx: i,
      scoreIdx: header.findIndex((value) => value.trim() === `${question} [Score]`),
      feedbackIdx: header.findIndex((value) => value.trim() === `${question} [Feedback]`),
    });
  }

  return blocks;
}

function parseSubmittedAtIso(raw: string | null): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(/\sEST$/i, " GMT-0500");
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed.toISOString();
}

export function parseInterestApplicationCsv(content: string): CoreTeamInterestSurveyResponse[] {
  const rows = parseCsvToRows(content).filter((row) => row.some((cell) => cell.trim().length > 0));
  if (rows.length < 2) return [];

  const header = rows[0]!.map((value) => value.trim());
  const timestampIdx = header.indexOf("Timestamp");
  const usernameIdx = header.indexOf("Username");
  const totalScoreIdx = header.indexOf("Total score");
  const fullNameIdx = header.indexOf("Full Name");
  const emailIdx = header.indexOf("Email Address");
  const questionBlocks = parseQuestionBlocks(header);

  const parsed: CoreTeamInterestSurveyResponse[] = [];

  for (const row of rows.slice(1)) {
    const email = normalizeEmail(cell(row, emailIdx));
    if (!email) continue;

    const answers: CoreTeamInterestSurveyAnswer[] = questionBlocks.map((block) => ({
      question: block.question,
      answer: cell(row, block.answerIdx),
      score: block.scoreIdx >= 0 ? cell(row, block.scoreIdx) || null : null,
      feedback: block.feedbackIdx >= 0 ? cell(row, block.feedbackIdx) || null : null,
    }));

    const submittedAtRaw = timestampIdx >= 0 ? cell(row, timestampIdx) || null : null;

    parsed.push({
      email,
      fullName: fullNameIdx >= 0 ? cell(row, fullNameIdx) || email : email,
      username: usernameIdx >= 0 ? cell(row, usernameIdx) || null : null,
      submittedAtRaw,
      submittedAtIso: parseSubmittedAtIso(submittedAtRaw),
      totalScore: totalScoreIdx >= 0 ? cell(row, totalScoreIdx) || null : null,
      answers: answers.filter((answer) => answer.answer.length > 0),
    });
  }

  parsed.sort((a, b) => {
    const at = a.submittedAtIso ?? "";
    const bt = b.submittedAtIso ?? "";
    if (bt !== at) return bt.localeCompare(at);
    return a.fullName.localeCompare(b.fullName, undefined, { sensitivity: "base" });
  });

  const latestByEmail = new Map<string, CoreTeamInterestSurveyResponse>();
  for (const response of parsed) {
    latestByEmail.set(response.email, response);
  }

  return [...latestByEmail.values()].sort((a, b) =>
    a.fullName.localeCompare(b.fullName, undefined, { sensitivity: "base" }),
  );
}

export function getCoreTeamInterestSurveyCsvAbsolutePath(): string {
  const configured = process.env.TASK_ANALYSIS_CORE_TEAM_INTEREST_SURVEY_CSV?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...CSV_RELATIVE.split("/"));
}

function getInterestSurveyResponsesAbsolutePath(): string {
  const configured = process.env.TASK_ANALYSIS_CORE_TEAM_INTEREST_SURVEY_RESPONSES_JSON?.trim();
  if (configured) {
    return path.isAbsolute(configured)
      ? configured
      : path.join(process.cwd(), configured);
  }
  return path.join(process.cwd(), ...RESPONSES_RELATIVE.split("/"));
}

function readInterestSurveyResponsesFile(): InterestSurveyResponsesFile {
  const file = getInterestSurveyResponsesAbsolutePath();
  if (!existsSync(file)) {
    return { updatedAtIso: new Date(0).toISOString(), sourceCsvPath: null, responses: [] };
  }
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<InterestSurveyResponsesFile>;
    const responses = Array.isArray(parsed.responses) ? parsed.responses : [];
    return {
      updatedAtIso:
        typeof parsed.updatedAtIso === "string"
          ? parsed.updatedAtIso
          : new Date(0).toISOString(),
      sourceCsvPath:
        typeof parsed.sourceCsvPath === "string" ? parsed.sourceCsvPath : null,
      responses: responses.filter(
        (response): response is CoreTeamInterestSurveyResponse =>
          typeof response === "object" &&
          response !== null &&
          typeof (response as CoreTeamInterestSurveyResponse).email === "string" &&
          typeof (response as CoreTeamInterestSurveyResponse).fullName === "string" &&
          Array.isArray((response as CoreTeamInterestSurveyResponse).answers),
      ),
    };
  } catch {
    return { updatedAtIso: new Date(0).toISOString(), sourceCsvPath: null, responses: [] };
  }
}

export function loadCoreTeamInterestSurveyResponses(): CoreTeamInterestSurveyResponse[] {
  return readInterestSurveyResponsesFile().responses;
}

export function loadCoreTeamInterestSurveyByEmail(): Map<string, CoreTeamInterestSurveyResponse> {
  const map = new Map<string, CoreTeamInterestSurveyResponse>();
  for (const response of loadCoreTeamInterestSurveyResponses()) {
    map.set(response.email.toLowerCase(), response);
  }
  return map;
}

export function loadCoreTeamInterestSurveyForApplicant(input: {
  email: string | null;
}): CoreTeamInterestSurveyResponse | null {
  const email = normalizeEmail(input.email);
  if (!email) return null;
  return loadCoreTeamInterestSurveyByEmail().get(email) ?? null;
}

export function getCoreTeamInterestSurveyStatus(): {
  responsesFilePath: string;
  responsesFileExists: boolean;
  responseCount: number;
  updatedAtIso: string | null;
  defaultCsvPath: string;
  defaultCsvExists: boolean;
} {
  const file = readInterestSurveyResponsesFile();
  const responsesFilePath = getInterestSurveyResponsesAbsolutePath();
  const defaultCsvPath = getCoreTeamInterestSurveyCsvAbsolutePath();
  return {
    responsesFilePath,
    responsesFileExists: existsSync(responsesFilePath),
    responseCount: file.responses.length,
    updatedAtIso: file.responses.length > 0 ? file.updatedAtIso : null,
    defaultCsvPath,
    defaultCsvExists: existsSync(defaultCsvPath),
  };
}

async function writeInterestSurveyResponsesFile(
  input: Omit<InterestSurveyResponsesFile, "updatedAtIso">,
): Promise<string> {
  const outPath = getInterestSurveyResponsesAbsolutePath();
  const payload: InterestSurveyResponsesFile = {
    ...input,
    updatedAtIso: new Date().toISOString(),
  };
  await mkdir(path.dirname(outPath), { recursive: true });
  await writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
  return outPath;
}

function resolveProfileByEmail(email: string): {
  userId: string;
  displayName: string;
  email: string | null;
} | null {
  const normalized = email.toLowerCase();
  const profile = loadUserLookupProfiles().find(
    (row) => row.email?.trim().toLowerCase() === normalized,
  );
  if (!profile) return null;
  return {
    userId: profile.id,
    displayName: profile.fullName,
    email: profile.email,
  };
}

function isUuidLikeDisplayName(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

export async function importCoreTeamInterestApplicationSurvey(input: {
  csvPath?: string | null;
  syncApplicants?: boolean;
}): Promise<CoreTeamInterestSurveyImportResult> {
  const csvPath = input.csvPath?.trim() || getCoreTeamInterestSurveyCsvAbsolutePath();
  if (!existsSync(csvPath)) {
    throw new Error(`Interest application CSV not found at ${csvPath}`);
  }

  const responses = parseInterestApplicationCsv(readFileSync(csvPath, "utf8"));
  const responsesFilePath = await writeInterestSurveyResponsesFile({
    sourceCsvPath: csvPath,
    responses,
  });

  let applicantsAdded = 0;
  let applicantsAlreadyListed = 0;
  const unmatchedEmails: string[] = [];

  if (input.syncApplicants !== false) {
    const existingEmails = new Set(
      loadCoreTeamApplicantRecords()
        .map((row) => normalizeEmail(row.email))
        .filter((email): email is string => Boolean(email)),
    );

    for (const response of responses) {
      const profile = resolveProfileByEmail(response.email);
      if (!profile) {
        unmatchedEmails.push(response.email);
        continue;
      }

      const displayName =
        response.fullName.trim() &&
        !isUuidLikeDisplayName(response.fullName)
          ? response.fullName.trim()
          : profile.displayName;

      const notes = response.submittedAtRaw
        ? `Interest application survey submitted ${response.submittedAtRaw}. Total score: ${response.totalScore ?? "—"}.`
        : `Interest application survey imported. Total score: ${response.totalScore ?? "—"}.`;

      const wasListed = existingEmails.has(response.email);

      const { alreadyListed } = await appendCoreTeamApplicantRecord({
        userId: profile.userId,
        displayName,
        email: response.email,
        notes: wasListed ? null : notes,
      });

      if (alreadyListed || existingEmails.has(response.email)) {
        applicantsAlreadyListed += 1;
      } else {
        applicantsAdded += 1;
        existingEmails.add(response.email);
      }
    }
  }

  return {
    responseCount: responses.length,
    responsesSaved: responses.length,
    applicantsAdded,
    applicantsAlreadyListed,
    unmatchedEmails,
    responsesFilePath,
    sourceCsvPath: csvPath,
  };
}
