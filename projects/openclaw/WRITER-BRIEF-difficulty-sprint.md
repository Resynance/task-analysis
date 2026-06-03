# OpenClaw sprint — raising task difficulty

**Audience:** Task writers shipping to Fleet (OpenClaw / Nina Patel target)  
**You control:** Task **prompt** and **rubric** only  
**You do not control:** World seed data, environment fixtures, or verifier code

---

## Goal

Tasks should require **multi-step reasoning** across evidence that already exists in the persona world—not longer prompts, numbered micro-steps, or file paths that spoon-feed the agent.

Tasks in this sprint require **30+ tool calls** in a strong trace, with reads from **multiple source types** and an artifact where **every material fact is traceable** to a prior read.

---

## The rule

| **Prompt** | **Rubric** |
|------------|------------|
| States the **outcome**, **audience**, and **which kinds of truth matter** (e.g. executed agreement, latest internal status, ticket export counts). | States what must be **proven** from which reads. Use **must** for difficulty; **nice** for polish. |
| Stays short and natural (how a busy operator would ask). | Defines **checkable** failures (wrong count, missing rejection reason, unsigned source used). |
| Does **not** list paths, IDs, or step-by-step procedures. | Does **not** assume data you cannot add to the world. |

**Never** add difficulty by inventing fixtures in the prompt. If the world cannot support a rubric line, escalate to world owners—do not fake it.

---

## Possible ways to add difficulty (examples)

Common patterns for Nina Patel style tasks. They are not the only approaches; combine or adapt as fits your prompt and rubric.

### 1. Multi-source binding

Require facts that need **at least two evidence types** already in the persona, for example:

- Formal PDF + internal Slack export  
- Resident mail + support spreadsheet + triage Slack  
- Team calendar + inspector mail + saved plan  

**Prompt:** name the categories (“formal rollout materials”, “latest internal triage”).  
**Rubric must:** major claims traceable to reads in each required category.

### 2. Reconciliation without spoon-feeding

Force judgment when sources can disagree:

- “If mail and the spreadsheet conflict, follow the **most recent** vendor update.”  
- “Status must reflect **latest** internal triage, not only the first resident email.”  
- “Use the **executed** agreement only—not negotiation materials **if both exist in the environment**.”

**Rubric must:** fail single-source shortcuts; fail using stale source when a newer read was available in trace.

### 3. Checkable outcomes

Prefer criteria an auditor can verify:

- Numeric affected count from spreadsheet rules (define filter in **rubric**, not prompt)  
- Each **rejected** vendor named with **which criterion failed** and evidence  
- Inspection slot with **no calendar conflict** and clearance deadline met  
- Partner update separates **externally committed** vs **internal-only** points  

---

## Difficulty ladder (self-check before submit)

| Level | Prompt | Rubric must |
|-------|--------|-------------|
| Baseline | One deliverable, vague “pull together” | Quality / clarity only |
| **+1** | Names 2+ evidence **types** + audience | Each major claim tied to a read type |
| **+2** | Reconciliation or quantitative ask | Count, rejection list, or date/deadline logic |
| **+3** | Two deliverables or “latest wins” rules | All of the above; fail one-file generic summaries |

Aim for **+2** on new work.

---

## Examples — Nina Patel sprint tasks (prompt/rubric only)

These match recent production tasks. Upgrade **wording + rubric musts**; do not change world seed.

### Partner rollout update

**Prompt (harder):**  
Draft a short **external** rollout update: what we’ve delivered vs what we **committed to in formal rollout materials**, what’s still open, and realistic next steps. Use **written rollout requirements** and **latest internal discussion**—only include internal points if they’re confirmed and **safe for a partner**. No blame or unsupported promises.

**Rubric must:** externally quotable commitment from formal PDF read; status from latest Slack/thread read; separates confirmed / in progress / not started; must not include unsupported dates or internal blame.

---

### Contract intake & ops handoff (Oak Bend)

**Prompt (harder):**  
From the **executed** Oak Bend services agreement, build the standard internal handoff checklist (owners, due dates, filings, risks). Save where ops expects handoffs. Draft an ops note highlighting **next-30-day** obligations and anything that could **block** handoff.

**Rubric must:** obligations only from signed/executed agreement reads; minimum N rows with owner + due date; ops note references ≥3 checklist items; no legal conclusions beyond agreement text.

---

### Building B laundry escalation

**Prompt (harder):**  
Escalation brief for my file: what residents reported, **affected count from support/ticket data** (not an estimate), status per **latest internal triage**, owner, next steps. Save under Resident Support; wording safe if forwarded.

**Rubric must:** issue from resident mail export; count matches spreadsheet filter defined in rubric (e.g. Building B + open + relevant category); status/owner from latest Slack triage read. Align required skills with rubric (e.g. add slack-export if triage is required).

---

### Vendor recommendation memo

**Prompt (harder):**  
Compare Procurement quotes; apply **recent** mail updates when they conflict with the sheet. Recompute line-item totals; flag total mismatches. **Rule out** anyone who can’t start by Friday or lacks valid insurance—**name each rejection and why**. Deliver a recommendation Rafael can use (template structure if available).

**Rubric must:** recalculated totals; flagged arithmetic errors; each excluded vendor has criterion + trace evidence; recommended vendor meets all active constraints for the stated deadline.

*Already the strongest of the five—tighten rubric musts more than the prompt.*

---

### Inspection recovery

**Prompt (harder):**  
Safest reschedule: **no conflict** with team calendar, honor inspector **latest** availability from mail, and meet the **clearance** deadline. Save a team plan and update my recovery list with **before / during / after** steps including the proposed slot.

**Rubric must:** slot verified against calendar export; respects latest inspector constraint from mail; plan names clearance deadline; recovery list has all three phases. Align required skills (calendar + mailbox) with rubric.

---

## Pre-submit checklist

- [ ] Prompt is **under ~500 characters** unless dual deliverables need it  
- [ ] At least **two evidence types** required for success (prompt intent + rubric must)  
- [ ] At least one **must** is objectively checkable (count, rejection, date, conflict-free slot)  
- [ ] No paths, IDs, or step lists in the prompt  
- [ ] Rubric **must** lines match data that **already exists** in the persona world  
- [ ] Required skills in metadata match what the rubric actually requires  

---

## When to escalate

Contact world / program owners if:

- The rubric needs a contradiction or decoy that is not in seed  
- A “latest mail overrides sheet” rule is required but mail fixtures are empty  
- Verifiers cannot express a checkable must you need  

---

*Internal reference: `projects/openclaw/trace-exports/tasks_last_24h_filtered.json` (24h Nina Patel subset). Audit expectations: `projects/openclaw/trace-exports/audit_trace_workflow_steps.py`.*

---

## PDF export

From the repo root:

```bash
npm run openclaw:writer-brief-pdf
```

Writes **`projects/openclaw/20260528-openclaw-sprint-difficulty-guide.pdf`** (includes Nina Patel task examples).

General version (no task examples): **`WRITER-BRIEF-difficulty-sprint-general.md`** and `npm run openclaw:writer-brief-pdf:general` → **`20260528-openclaw-sprint-difficulty-guide-general.pdf`**.
