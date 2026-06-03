import { spawn } from "node:child_process";

export type MentorshipSlackRefreshStatus =
  | "idle"
  | "running"
  | "succeeded"
  | "failed";

export type MentorshipSlackRefreshJob = {
  id: string;
  status: MentorshipSlackRefreshStatus;
  startedAtIso: string;
  finishedAtIso: string | null;
  exitCode: number | null;
  lines: string[];
  lineCount: number;
  command: string;
};

const MAX_LINES = 300;

type InternalState = {
  current: MentorshipSlackRefreshJob | null;
  childPid: number | null;
};

function state(): InternalState {
  const g = globalThis as typeof globalThis & {
    __mentorshipSlackRefreshState?: InternalState;
  };
  if (!g.__mentorshipSlackRefreshState) {
    g.__mentorshipSlackRefreshState = { current: null, childPid: null };
  }
  return g.__mentorshipSlackRefreshState;
}

function nowIso(): string {
  return new Date().toISOString();
}

function pushLine(job: MentorshipSlackRefreshJob, raw: string): void {
  const parts = raw
    .split(/\r?\n/)
    .map((s) => s.trimEnd())
    .filter((s) => s.length > 0);
  for (const part of parts) {
    job.lines.push(part);
    job.lineCount += 1;
  }
  if (job.lines.length > MAX_LINES) {
    job.lines.splice(0, job.lines.length - MAX_LINES);
  }
}

function npmCommand(): string {
  return process.platform === "win32" ? "npm.cmd" : "npm";
}

export function getMentorshipSlackRefreshJob(): MentorshipSlackRefreshJob | null {
  return state().current;
}

export function startMentorshipSlackRefreshJob(
  cwd: string,
): MentorshipSlackRefreshJob {
  const s = state();
  if (s.current?.status === "running") {
    return s.current;
  }

  const id = `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const cmd = npmCommand();
  const args = ["run", "mentorship:slack-members", "--", "--fetch"];
  const job: MentorshipSlackRefreshJob = {
    id,
    status: "running",
    startedAtIso: nowIso(),
    finishedAtIso: null,
    exitCode: null,
    lines: [],
    lineCount: 0,
    command: `${cmd} ${args.join(" ")}`,
  };

  s.current = job;
  pushLine(job, `[${job.startedAtIso}] Starting ${job.command}`);

  const child = spawn(cmd, args, {
    cwd,
    env: process.env,
    shell: false,
  });
  s.childPid = child.pid ?? null;
  pushLine(job, `[${nowIso()}] Spawned process pid=${s.childPid ?? "unknown"}`);

  child.stdout.setEncoding("utf8");
  child.stderr.setEncoding("utf8");
  child.stdout.on("data", (chunk: string) => pushLine(job, chunk));
  child.stderr.on("data", (chunk: string) => pushLine(job, chunk));

  child.on("error", (err) => {
    pushLine(job, `[${nowIso()}] Process error: ${err.message}`);
    job.status = "failed";
    job.exitCode = -1;
    job.finishedAtIso = nowIso();
    s.childPid = null;
  });

  child.on("close", (code) => {
    job.exitCode = code;
    job.status = code === 0 ? "succeeded" : "failed";
    job.finishedAtIso = nowIso();
    pushLine(
      job,
      `[${job.finishedAtIso}] Completed with status=${job.status}, exitCode=${code ?? "null"}`,
    );
    s.childPid = null;
  });

  return job;
}
