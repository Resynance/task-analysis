# OpenClaw sprint — raising task difficulty (general)

**Audience:** Task writers shipping to Fleet (OpenClaw)  
**You control:** Task **prompt** and **rubric** only  
**You do not control:** World seed data, environment fixtures, or verifier code

---

## Goal

Tasks should require **multi step reasoning** across evidence that already exists in the persona world. Do not add difficulty with longer prompts, numbered micro steps, or file paths that spoon feed the agent.

Tasks in this sprint require **30+ tool calls** in a strong trace, with reads from **multiple source types** and an artifact where **every material fact is traceable** to a prior read.

---

## The rule

| **Prompt** | **Rubric** |
|------------|------------|
| States the **outcome**, **audience**, and **which kinds of truth matter** (e.g. executed agreement, latest internal status, export counts). | States what must be **proven** from which reads. Use **must** for difficulty; **nice** for polish. |
| Stays short and natural (how a busy operator would ask). | Defines **checkable** failures (wrong count, missing rejection reason, wrong source type). |
| Does **not** list paths, IDs, or step-by-step procedures. | Does **not** assume data you cannot add to the world. |

Never add difficulty by inventing fixtures in the prompt. If the world cannot support a rubric line, escalate to world owners.

---

## Possible ways to add difficulty (examples)

Common patterns for OpenClaw tasks in this sprint. They are not the only approaches; combine or adapt as fits your prompt and rubric.

### 1. Multi source binding

Require facts that need **at least two evidence types** already in the persona, for example:

- Formal document (PDF or DOCX) + internal chat or mail export  
- External mail + operational spreadsheet + triage thread  
- Team calendar + stakeholder mail + saved plan or agenda  

**Prompt:** name the categories (what counts as authoritative for each kind of fact).  
**Rubric must:** major claims traceable to reads in each required category.

### 2. Reconciliation

Force judgment when sources can disagree:

- If mail and a spreadsheet conflict, follow the **most recent** update from the authoritative channel you define in rubric.  
- Status must reflect **latest** internal discussion, not only the earliest message.  
- Use the **executed** or **signed** record only when both that and draft materials exist in the environment.

**Rubric must:** fail single source shortcuts; fail using stale source when a newer read was available in trace.

### 3. Checkable outcomes

Prefer criteria an auditor can verify:

- Counts, totals, or scores derived from export data (define filters or formulas in **rubric**, not prompt)  
- Each **rejected** option named with **which criterion failed** and evidence  
- Scheduling choices that satisfy calendar, mail constraints, and stated deadlines together  
- External audience outputs that separate **committed** facts from **internal only** detail  

---

## Difficulty ladder (before submit)

| Level | Prompt | Rubric must |
|-------|--------|-------------|
| Baseline | One deliverable, vague “pull together” | Quality / clarity only |
| **+1** | Names 2+ evidence **types** + audience | Each major claim tied to a read type |
| **+2** | Reconciliation or quantitative ask | Count, rejection list, or date or deadline logic |
| **+3** | Two deliverables or “latest wins” rules | All of the above; fail one file generic summaries |

Aim for **+2** on new work.

---

## PDF export

```bash
npm run openclaw:writer-brief-pdf:general
```

Writes **`projects/openclaw/20260528-openclaw-sprint-difficulty-guide-general.pdf`**.
