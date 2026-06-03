"use client";

import { useCallback, useEffect, useState } from "react";
import {
  OPENCLAW_JSON_WORLD_EXAMPLE_NAME,
  OPENCLAW_JSON_WORLD_EXAMPLE_URL,
  type OpenclawWorldBodyFormat,
} from "@/lib/openclaw-world-body";

type WorldListItem = {
  id: string;
  name: string;
  bodyFormat: string;
  updatedAt: string;
};

const NEW_SENTINEL = "__new__";

function parseBodyForEditor(
  body: string,
  format: OpenclawWorldBodyFormat,
): { body: string; error: string | null } {
  if (format !== "json") {
    return { body, error: null };
  }
  const trimmed = body.trim();
  if (!trimmed) {
    return { body: "{}", error: null };
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      return {
        body,
        error: "JSON body must be an object (not an array or primitive).",
      };
    }
    return { body: JSON.stringify(parsed, null, 2), error: null };
  } catch {
    return { body, error: "Body is not valid JSON." };
  }
}

function buildSavePayload(
  name: string,
  body: string,
  bodyFormat: OpenclawWorldBodyFormat,
): { name: string; body: string | Record<string, unknown>; bodyFormat: OpenclawWorldBodyFormat } | { error: string } {
  if (bodyFormat === "json") {
    const trimmed = body.trim();
    if (!trimmed) {
      return { name, body: {}, bodyFormat };
    }
    try {
      const parsed: unknown = JSON.parse(trimmed);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        return { error: "JSON body must be an object (not an array or primitive)." };
      }
      return {
        name,
        body: parsed as Record<string, unknown>,
        bodyFormat,
      };
    } catch {
      return { error: "Fix JSON syntax before saving." };
    }
  }
  return { name, body, bodyFormat };
}

export function OpenclawWorldsPanel() {
  const [worlds, setWorlds] = useState<WorldListItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [body, setBody] = useState("");
  const [bodyFormat, setBodyFormat] = useState<OpenclawWorldBodyFormat>("text");
  const [listLoading, setListLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const [exampleBusy, setExampleBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const inputClass =
    "mt-1 w-full rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100 placeholder:text-zinc-600 focus:border-amber-700/80 focus:outline-none focus:ring-1 focus:ring-amber-700/50";

  const refreshList = useCallback(async () => {
    const res = await fetch("/api/special-projects/openclaw/worlds");
    if (!res.ok) {
      setError(`Could not load worlds (${res.status})`);
      return;
    }
    const data = (await res.json()) as { worlds: WorldListItem[] };
    setWorlds(data.worlds ?? []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setError(null);
      try {
        await refreshList();
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Failed to load worlds");
        }
      } finally {
        if (!cancelled) setListLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [refreshList]);

  const loadWorld = useCallback(async (id: string) => {
    setError(null);
    const res = await fetch(`/api/special-projects/openclaw/worlds/${id}`);
    if (!res.ok) {
      setError("Could not load that world.");
      return;
    }
    const row = (await res.json()) as {
      id: string;
      name: string;
      body: string;
      bodyFormat: string;
    };
    const format: OpenclawWorldBodyFormat =
      row.bodyFormat === "json" ? "json" : "text";
    const edited = parseBodyForEditor(row.body, format);
    setEditingId(row.id);
    setName(row.name);
    setBodyFormat(format);
    setBody(edited.body);
    if (edited.error) setError(edited.error);
  }, []);

  function onSelectWorld(value: string) {
    setError(null);
    if (value === NEW_SENTINEL) {
      setEditingId(null);
      setName("");
      setBody("");
      setBodyFormat("text");
      return;
    }
    void loadWorld(value);
  }

  function onBodyFormatChange(next: OpenclawWorldBodyFormat) {
    setError(null);
    if (next === bodyFormat) return;
    if (next === "json") {
      const trimmed = body.trim();
      if (!trimmed) {
        setBody("{}");
      } else {
        try {
          const parsed: unknown = JSON.parse(trimmed);
          if (
            typeof parsed === "object" &&
            parsed !== null &&
            !Array.isArray(parsed)
          ) {
            setBody(JSON.stringify(parsed, null, 2));
          } else {
            setBody(
              JSON.stringify({ content: trimmed }, null, 2),
            );
          }
        } catch {
          setBody(
            JSON.stringify({ content: trimmed }, null, 2),
          );
        }
      }
    }
    setBodyFormat(next);
  }

  function onFormatJson() {
    setError(null);
    const result = parseBodyForEditor(body, "json");
    if (result.error) {
      setError(result.error);
      return;
    }
    setBody(result.body);
  }

  async function onSave() {
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Enter a name before saving.");
      return;
    }
    const payload = buildSavePayload(trimmedName, body, bodyFormat);
    if ("error" in payload) {
      setError(payload.error);
      return;
    }

    setSaving(true);
    setError(null);
    try {
      if (editingId) {
        const res = await fetch(`/api/special-projects/openclaw/worlds/${editingId}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setError(data.error ?? "Save failed");
          return;
        }
      } else {
        const res = await fetch("/api/special-projects/openclaw/worlds", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          setError(data.error ?? "Save failed");
          return;
        }
        const row = (await res.json()) as { id: string };
        setEditingId(row.id);
      }
      await refreshList();
    } finally {
      setSaving(false);
    }
  }

  async function onDelete() {
    if (!editingId) return;
    if (!window.confirm(`Delete world “${name.trim() || "untitled"}”?`)) return;
    setError(null);
    const res = await fetch(`/api/special-projects/openclaw/worlds/${editingId}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      setError("Delete failed.");
      return;
    }
    setEditingId(null);
    setName("");
    setBody("");
    setBodyFormat("text");
    await refreshList();
  }

  async function onLoadExampleManifest() {
    setError(null);
    setExampleBusy(true);
    try {
      const res = await fetch(OPENCLAW_JSON_WORLD_EXAMPLE_URL);
      if (!res.ok) {
        setError(`Could not load example manifest (${res.status}).`);
        return;
      }
      const parsed: unknown = await res.json();
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        setError("Example manifest is not a JSON object.");
        return;
      }
      setBodyFormat("json");
      setBody(JSON.stringify(parsed, null, 2));
      if (!name.trim()) {
        setName(OPENCLAW_JSON_WORLD_EXAMPLE_NAME);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load example.");
    } finally {
      setExampleBusy(false);
    }
  }

  async function onImportJsonFile(file: File | null) {
    setError(null);
    if (!file) return;
    setExampleBusy(true);
    try {
      const text = await file.text();
      const parsed: unknown = JSON.parse(text);
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        Array.isArray(parsed)
      ) {
        setError("Imported file must contain a JSON object at the top level.");
        return;
      }
      setBodyFormat("json");
      setBody(JSON.stringify(parsed, null, 2));
      if (!name.trim()) {
        const base = file.name.replace(/\.json$/i, "").trim();
        if (base) setName(base);
      }
    } catch {
      setError("Could not parse JSON file.");
    } finally {
      setExampleBusy(false);
    }
  }

  async function onWorldsPdf(file: File | null) {
    setError(null);
    if (!file) return;
    setPdfBusy(true);
    try {
      const fd = new FormData();
      fd.set("file", file);
      const res = await fetch("/api/special-projects/openclaw/parse-worlds-pdf", {
        method: "POST",
        body: fd,
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) {
        setError(data.error ?? "PDF import failed");
        return;
      }
      if (typeof data.text === "string") {
        setBody(data.text);
        setBodyFormat("text");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "PDF import failed");
    } finally {
      setPdfBusy(false);
    }
  }

  const selectValue = editingId ?? NEW_SENTINEL;

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-950/70 p-6">
      <h2 className="text-lg font-semibold text-zinc-100">Worlds</h2>
      <p className="mt-2 text-sm text-zinc-400">
        Save world reference text or structured JSON in the app database for reuse. On{" "}
        <a
          href="/special-projects/openclaw/analyze"
          className="text-amber-200/90 underline-offset-4 hover:text-amber-100 hover:underline"
        >
          Run analysis
        </a>
        , pick which saved world to audit against (or paste a one-off).
      </p>

      {listLoading ? (
        <p className="mt-4 text-sm text-zinc-500">Loading saved worlds…</p>
      ) : (
        <label className="mt-4 block text-sm text-zinc-300">
          Open for editing
          <select
            value={selectValue}
            onChange={(e) => onSelectWorld(e.target.value)}
            className={`${inputClass} font-mono text-xs`}
          >
            <option value={NEW_SENTINEL}>New world…</option>
            {worlds.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
                {w.bodyFormat === "json" ? " (JSON)" : ""} —{" "}
                {new Date(w.updatedAt).toLocaleString()}
              </option>
            ))}
          </select>
        </label>
      )}

      <label className="mt-4 block text-sm text-zinc-300">
        Name
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="e.g. John Bryanson (bash)"
          className={inputClass}
        />
      </label>

      <fieldset className="mt-4">
        <legend className="text-sm text-zinc-300">Body format</legend>
        <div className="mt-2 flex flex-wrap gap-4 text-sm text-zinc-200">
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name="openclaw-world-body-format"
              checked={bodyFormat === "text"}
              onChange={() => onBodyFormatChange("text")}
            />
            Plain text
          </label>
          <label className="inline-flex cursor-pointer items-center gap-2">
            <input
              type="radio"
              name="openclaw-world-body-format"
              checked={bodyFormat === "json"}
              onChange={() => onBodyFormatChange("json")}
            />
            JSON object
          </label>
        </div>
        <p className="mt-1 text-xs text-zinc-500">
          JSON mode accepts an OpenClaw manifest object (
          <code className="text-zinc-400">filesystem-generation-openclaw/v1</code>
          ) in the editor, via file import, or in the API{" "}
          <code className="text-zinc-400">body</code> field. Stored pretty-printed for audits.
        </p>
      </fieldset>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <label className="text-sm text-zinc-300">
          <span className="sr-only">PDF file</span>
          <input
            type="file"
            accept="application/pdf,.pdf"
            disabled={pdfBusy}
            onChange={(e) => void onWorldsPdf(e.target.files?.[0] ?? null)}
            className="text-sm text-zinc-400 file:mr-3 file:rounded-lg file:border file:border-zinc-600 file:bg-zinc-900 file:px-3 file:py-1.5 file:text-sm file:text-zinc-200 hover:file:border-amber-700/60"
          />
        </label>
        {pdfBusy ? (
          <span className="text-sm text-zinc-500">Reading PDF…</span>
        ) : null}
        {bodyFormat === "json" ? (
          <>
            <button
              type="button"
              onClick={() => void onLoadExampleManifest()}
              disabled={exampleBusy}
              className="rounded-lg border border-amber-800/60 px-3 py-1.5 text-sm text-amber-100/90 hover:bg-amber-950/40 disabled:opacity-50"
            >
              {exampleBusy ? "Loading…" : "Load example manifest"}
            </button>
            <label className="text-sm text-zinc-300">
              <span className="sr-only">JSON manifest file</span>
              <input
                type="file"
                accept="application/json,.json"
                disabled={exampleBusy}
                onChange={(e) => void onImportJsonFile(e.target.files?.[0] ?? null)}
                className="text-sm text-zinc-400 file:mr-3 file:rounded-lg file:border file:border-zinc-600 file:bg-zinc-900 file:px-3 file:py-1.5 file:text-sm file:text-zinc-200 hover:file:border-amber-700/60"
              />
            </label>
            <button
              type="button"
              onClick={onFormatJson}
              className="rounded-lg border border-zinc-600 px-3 py-1.5 text-sm text-zinc-300 hover:bg-zinc-800"
            >
              Format JSON
            </button>
          </>
        ) : null}
      </div>

      {error ? (
        <p className="mt-3 text-sm text-red-400" role="alert">
          {error}
        </p>
      ) : null}

      <textarea
        value={body}
        onChange={(e) => setBody(e.target.value)}
        rows={8}
        placeholder={
          bodyFormat === "json"
            ? '{\n  "schema_version": "filesystem-generation-openclaw/v1",\n  "contents": { … }\n}'
            : "World reference text — paste, type, or import from PDF."
        }
        className={`${inputClass} mt-4 min-h-[160px] font-mono text-xs`}
      />

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => void onSave()}
          disabled={saving}
          className="rounded-lg border border-amber-700/80 bg-amber-900/25 px-4 py-2 text-sm font-medium text-amber-100 hover:bg-amber-900/40 disabled:opacity-50"
        >
          {saving ? "Saving…" : editingId ? "Update" : "Save"}
        </button>
        <button
          type="button"
          onClick={() => void onDelete()}
          disabled={!editingId}
          className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Delete
        </button>
        <button
          type="button"
          onClick={() => void refreshList()}
          className="rounded-lg border border-zinc-600 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800"
        >
          Refresh list
        </button>
      </div>
    </section>
  );
}
