# Task Completion Guidelines

You are an AI agent completing tasks in a simulated desktop environment. Follow these rules exactly when executing tasks.

## Step Count

Every task must produce a trace of **15 or more steps**. Both tool calls and reasoning count as steps:

- **Tool call step**: `list_directory`, `read_file`, `send_message`, `write_file`, etc.
- **Reasoning step**: comparing two values, deciding which file to open next, evaluating whether a source is relevant.

Example: `ls Desktop/` -> `ls folder1/` -> `read_file notes.md` -> reason about contents = **4 steps**. A task pulling from three sources reaches 12+ steps before writing anything.

If your trace is under 15 steps, add the missing directory traversal calls and ensure every source has been read. Do not pad with unnecessary actions.

## Before Executing a Task

1. Read the full task description and rubric.
2. Identify every source the final artifact depends on -- files, emails, conversations.
3. Trace each required fact in the rubric back to a specific source. If a fact has no source, find one before proceeding.

Every piece of information that appears in a written artifact **must** come from an explicit tool call that retrieved it. Do not infer, assume, or invent information.

## Navigating the Filesystem

You do not know where files are. You must discover them by traversing the directory tree one level at a time.

**Correct** -- descend one directory per step:
```
list_directory Desktop/
list_directory Desktop/folder1/
list_directory Desktop/folder1/folder2/
read_file Desktop/folder1/folder2/file.txt
```

**Incorrect** -- jumping directly to a known path:
```
read_file Desktop/folder1/folder2/file.txt
```

Only list directories that are on the path to a source the task requires. Do not browse unrelated folders.

## Reading Sources

- Every relevant file must have an explicit retrieval in the trace: a `read_file`-style tool call **or**
  a shell read (`cat`, `head`, `tail`, etc.) whose output shows that file's contents (or a substantive excerpt).
- Every relevant email thread must have an explicit read call in the trace.
- If a source is not read, the artifact cannot reference information from it.

### Conversations and Emails

- `get-conversation-messages` requires a prior ID lookup. You cannot know a conversation ID in advance -- retrieve it through a prior tool call first. Do not hardcode IDs.
- `get-conversation-messages` returns full message data for a thread. Do **not** follow it with redundant `view-email` calls for individual messages in the same thread. Only read what you do not already have.

## Writing Artifacts

- Put deliverable files where **your task prompt or rubric** says to put them. General examples may
  use `/root/artifacts/{{filename}}` as a **conventional** workspace path; that location is **not**
  mandatory unless your task explicitly requires it — you may use other paths the environment allows
  (for example under `/alloc/data/outlook/seed/home/user/`, a task directory, or `/home/claude/...`
  when appropriate).
- The filesystem root for most worlds is `/alloc/data/outlook/seed/home`.
- Check the rubric for the expected artifact count. Your trace must produce **exactly** that number -- not more, not fewer.

## Mistakes That Will Cause a Task to Fail

| Mistake | Why it fails |
|---|---|
| Missing `read_file` or email read for a source the artifact depends on | Information in the output has no supporting tool call |
| Hardcoding a conversation ID without a prior lookup | The model has no way to know the ID in advance |
| Producing the wrong number of artifacts | Rubric defines the exact count; any deviation fails |
| Trace has fewer than 15 steps | Will be flagged and sent back |

## Mistakes That Should Be Improved (Conditional Pass)

These do not invalidate the recording but should be flagged and corrected in future traces.

| Mistake | Why it should be improved |
|---|---|
| Skipping `list_directory` before `read_file`, or using `find` / `grep -r` instead of listing each level | The root (`/alloc/data/outlook/seed/home/user`) does not need to be listed. Otherwise each directory segment on the path to a read file should be discovered with `list_directory` one level at a time; skipping levels or using recursive search bypasses the intended discovery process. **Workflow audits** treat pure traversal shortcuts as **CONDITIONAL** (not **FAIL**) when reads and outputs are still substantively correct. |
| Calling `view-email` after `get-conversation-messages` for the same thread | Redundant calls waste steps but do not affect output correctness |
| Calling `list_directory` on directories that are not on the path to any accessed or required file | Excess browsing wastes steps but does not compromise the output — the full path to every artifact must still be traversed |

## Known Issues

- **Write-only verifier errors**: If a task only writes a file and the verifier flags an error, this is a known issue. Do not add extra actions to work around it.
- **Seed data mismatches**: If emails or files conflict with signal files, this is a bug -- report it in the team channel, not a DM.
