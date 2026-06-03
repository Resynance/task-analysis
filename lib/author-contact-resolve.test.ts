import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildUserProfileById,
  isValidAuthorDisplayName,
  resolveAuthorContact,
} from "@/lib/author-contact-resolve";
import type { UserLookupProfile } from "@/lib/users-lookup";

describe("author-contact-resolve", () => {
  const profiles: UserLookupProfile[] = [
    {
      id: "16b968ca-5c19-462c-997a-f4672070c6ff",
      fullName: "Harun christo",
      email: "harunchristo@gmail.com",
    },
  ];
  const profileById = buildUserProfileById(profiles);

  it("resolves id to email from users.json", () => {
    const contact = resolveAuthorContact(
      "id:16b968ca-5c19-462c-997a-f4672070c6ff",
      {},
      profileById,
    );
    expect(contact.email).toBe("harunchristo@gmail.com");
    expect(contact.label).toContain("harunchristo@gmail.com");
  });

  it("falls back to extra created_by_email when not in users.json", () => {
    const contact = resolveAuthorContact(
      "id:0ee722b0-ff0c-4bc9-b64e-cdb40d9707db",
      {
        created_by: "0ee722b0-ff0c-4bc9-b64e-cdb40d9707db",
        created_by_name: "Jermaine Ogwuda",
        created_by_email: "jermaineog-@hotmail.com",
      },
      profileById,
    );
    expect(contact.email).toBe("jermaineog-@hotmail.com");
    expect(contact.name).toBe("Jermaine Ogwuda");
  });

  it("rejects uuid-like display names", () => {
    expect(isValidAuthorDisplayName("6ffe47fa-8d77-4db3-971b-54ece154369b")).toBe(false);
    expect(isValidAuthorDisplayName("Ada Lovelace")).toBe(true);
  });

  it("falls back to prompts/tryouts.csv for tryouts import when email missing", () => {
    const root = mkdtempSync(path.join(tmpdir(), "tryouts-csv-resolve-"));
    const promptsDir = path.join(root, "prompts");
    mkdirSync(promptsDir, { recursive: true });
    writeFileSync(
      path.join(promptsDir, "tryouts.csv"),
      [
        "task_id,task_key,created_at,created_by_id,created_by_name,created_by_email,lifecycle_status,prompt,env_key",
        '"t1","k1","2026-01-01T00:00:00Z","feedface-0001-4000-8000-000000000001","CSV Author","csv.author@example.com","production","Hello","quickbooks"',
      ].join("\n"),
      "utf8",
    );

    const contact = resolveAuthorContact(
      "id:feedface-0001-4000-8000-000000000001",
      {
        import_project_key: "tryouts",
        created_by: "feedface-0001-4000-8000-000000000001",
      },
      new Map(),
      { rootDir: root },
    );

    expect(contact.email).toBe("csv.author@example.com");
    expect(contact.name).toBe("CSV Author");
    rmSync(root, { recursive: true, force: true });
  });

  it("falls back to tryouts.csv for name when email already resolved", () => {
    const root = mkdtempSync(path.join(tmpdir(), "tryouts-csv-name-"));
    const promptsDir = path.join(root, "prompts");
    mkdirSync(promptsDir, { recursive: true });
    const authorId = "6ffe47fa-8d77-4db3-971b-54ece154369b";
    writeFileSync(
      path.join(promptsDir, "tryouts.csv"),
      [
        "task_id,task_key,created_at,created_by_id,created_by_name,created_by_email,lifecycle_status,prompt,env_key",
        `"t1","k1","2026-01-01T00:00:00Z","${authorId}","Austin Turner","austimurn@gmail.com","production","Hello","fos-hr"`,
      ].join("\n"),
      "utf8",
    );

    const profiles: UserLookupProfile[] = [
      {
        id: authorId,
        fullName: authorId,
        email: "austimurn@gmail.com",
      },
    ];
    const contact = resolveAuthorContact(
      `id:${authorId}`,
      {
        import_project_key: "tryouts",
        created_by: authorId,
      },
      buildUserProfileById(profiles),
      { rootDir: root },
    );

    expect(contact.email).toBe("austimurn@gmail.com");
    expect(contact.name).toBe("Austin Turner");
    rmSync(root, { recursive: true, force: true });
  });
});
