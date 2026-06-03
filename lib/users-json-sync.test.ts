import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { TaskRow } from "@/lib/dataset/prompts-json";
import {
  collectAuthorCandidatesFromTaskRows,
  syncUsersJsonMembers,
} from "@/lib/users-json-sync";

describe("users-json-sync", () => {
  it("collects unique authors from task rows", () => {
    const rows: TaskRow[] = [
      {
        id: "1",
        key: "k1",
        created_at: "2026-01-01T00:00:00Z",
        created_by: "abc-123",
        created_by_name: "Ada Lovelace",
        created_by_email: "ada@example.com",
      },
      {
        id: "2",
        key: "k2",
        created_at: "2026-01-01T00:00:00Z",
        created_by: "abc-123",
        created_by_name: "Ada L",
        created_by_email: "ada@example.com",
      },
    ];
    expect(collectAuthorCandidatesFromTaskRows(rows)).toHaveLength(1);
    expect(collectAuthorCandidatesFromTaskRows(rows)[0]?.full_name).toBe("Ada Lovelace");
  });

  it("adds missing members and fills empty email", () => {
    const root = mkdtempSync(path.join(tmpdir(), "users-sync-"));
    const usersPath = path.join(root, "users", "users.json");
    mkdirSync(path.dirname(usersPath), { recursive: true });
    writeFileSync(
      usersPath,
      JSON.stringify({
        members: [
          {
            id: "existing-id",
            full_name: "Existing User",
            email: null,
          },
        ],
      }),
      "utf8",
    );

    const result = syncUsersJsonMembers(
      [
        {
          id: "existing-id",
          full_name: "Existing User",
          email: "existing@example.com",
        },
        {
          id: "new-id",
          full_name: "New User",
          email: "new@example.com",
        },
      ],
      { usersJsonPath: usersPath },
    );

    expect(result.added).toBe(1);
    expect(result.updated).toBe(1);
    expect(result.total).toBe(2);

    const written = JSON.parse(readFileSync(usersPath, "utf8")) as {
      members: Array<{ id: string; email: string | null }>;
    };
    const existing = written.members.find((m) => m.id === "existing-id");
    const added = written.members.find((m) => m.id === "new-id");
    expect(existing?.email).toBe("existing@example.com");
    expect(added?.email).toBe("new@example.com");

    rmSync(root, { recursive: true, force: true });
  });
});
