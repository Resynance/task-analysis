# #openclaw-task-writing-sprint — discussion about skills

Full channel history, text only (no attachments). Includes full threads where any message mentions “skill” / “skills”.

## Thread 1775755293.581459
_9 message(s)_

### Andrew Stelmach (@andrew.s) · 2026-04-09T17:21:33.581Z

<!channel> The village asks and it shall receive :lobster:

I'll be helping here and taking over as jeff is OOO for a few days next week.

Great work this sprint! We've received feedback on tasks, and here's what we'll be adjusting:

1. *Fewer, deeper worlds (20 total)*
    a. We want to recreate what we have on our personal computers as closely as possible. Practically this means that ~90% of the files that we have on our computers are irrelevant/unhelpful for a given task at hand (i.e. folders with photos, taxes, scanned documents, notes, etc). In your world submissions, specify these irrelevant files. You don't need to link the exact files/photos (you can if you want), but can describe it medium-level like "a pictures folder that has subfolders of my kids, dogs, Grand Canyon national park". noise = exclude and keep at a high level described, signal files = include in submission (can upload in a zip or include full text in submission)
    b. File length and depth should also increase by an order of magnitude — think multi-page PDFs instead of 10-line markdown files, or a 20-message email chain instead of a single email. This will come from a combination of your world submissions and our generation process.
    c. We would also like to integrate <https://docs.openclaw.ai/concepts/memory|memory> (more on that later) and <https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview|skills>. 
        i. If you're unfamiliar with skills, tldr is that they're markdown files that are dynamically read by the ai agent when relevant in order to save context and give specific instructions on how to do something (i.e. here's how to create a pdf). 
        ii. Adding a bunch of memories and skills that are irrelevant to the task at hand (like skills for how to navigate your personal photos directory when the task is to do your taxes) would be helpful. There's a ton of skills published open source that can be copied as-is (you can just link these to us in your world submission) at
            1. <https://github.com/VoltAgent/awesome-openclaw-skills>
            2. <https://github.com/anthropics/skills>
            3. <https://github.com/openclaw/skills>
            4. <https://github.com/openclaw/openclaw/tree/main/skills>
        iii. regarding 1(b) - means a lot of skills, daily notes from the memory + long `MEMORY.md` file!
    d. Context clues should be spread out across different sources, like allergies being in a camp medical form. A good idea to not make the task impossible is to use memories to point in the right direction
2. *Adding in a memory system*
    a. If you're unfamiliar with memory, tldr is they are files that an agent writes to as you interact with it to save important higher-level info. It's always loaded into context at the start of each conversation. We'll be focusing on the <https://docs.openclaw.ai/concepts/memory|openclaw version of memory> that has a `MEMORY.md` for higher-level longer term memory, and the `memory/YYYY-MM-DD.md` files that are daily notes.
    b. we'll add support for this in our evaluation harness. for now a good idea would be to have all of the necessary info for the task in the memory file, later we can add tools to add something to a memory
    c.  As a part of your world submission pdf, include a section for the `MEMORY.md` and daily notes
3. *Graded Artifacts/Files*
    a. We'd like to expand the rubric to also validate generated files. For example, generating an excel spreadsheet of your past week's meals. 
    b. For now I'd like to stick to markdown, docx, csv, and xlsx files since they're easy to parse and generate. Will stay away from pptx for now
    c. in your prompts for the graded artifacts, they should say what to output like "create an excel file" or else the model won't do it automatically / won't know what to output 
    d. The number of graded artifacts for each world should be between 1-20 for now
4. *Atomic Rubrics* 
    a. Rubrics should be more atomic, meaning we should decouple rubrics from the rationale
        i. e.g. if you ask for the rubric to basically be “no shellfish, walking distance, etc” and the right answer is “acme restaurant” and the model doesn’t specifically call out that acme has no shellfish etc in the trace, it’ll fail it even though the right item is
5. *Increasing the trajectory length of tasks*
    a. We'd like tasks to be 20-50 steps 
    b. Multi-file reconciliation, the model should need to get context from multiple sources (email, filesystem) and directories.
For this sprint, we'll target 20 worlds x 10 tasks = 200 total tasks on the same environment as before (forums homes fs)


*Specifically what you need to do:*
• Brainstorm your worlds and the content it'll have in there. Since we'll be creating only 20 worlds for now, feel free to pair up with others if you'd like!
    ◦ You're allowed to amend your previous submissions
    ◦ You're allowed to come up with novel use cases, or use cases can be the same / similar to the existing use cases
• We'll send over a sample soon for a world submission pdf
• We'll open up a thread for collecting the world submission pdfs as before. We'll take the first 20 world submissions, and practically the pdfs should be roughly 2-3x longer from these more in-depth worlds.
• Add yourself to this sign up sheet under the new one "Sprint 3" <https://docs.google.com/spreadsheets/d/1ima0tAs2PHjWR_Wmjoqim_q6pRFaosxn/edit?gid=1270648108#gid=1270648108>
• Targeting a rough deadline for these afternoon 4/10 EST so we can have the targets up for writing friday night!

### Aiko Jio (@aiko.jio1995) · 2026-04-09T17:33:16.629Z _(context)_

Let's go :lobster:

### U0AF1DJQ5RN · 2026-04-09T17:35:57.748Z _(context)_

we've arrived

### U0AEMSDE48N · 2026-04-09T17:47:34.676Z _(context)_

If we pair up do we put both names in one cell ?

### Andrew Stelmach (@andrew.s) · 2026-04-09T17:47:47.256Z _(context)_

yup!

### Andrew Stelmach (@andrew.s) · 2026-04-09T17:48:05.007Z _(context)_

~or you can just duplicate~

edit: prob easier to just put both names like `Person 1 + Person 2`

### U0AEPU8QNCS · 2026-04-09T18:03:03.671Z _(context)_

is there any set deadline?

### Andrew Stelmach (@andrew.s) · 2026-04-09T18:06:03.265Z _(context)_

Midday friday-ish EST so we can have the targets up for writing friday night!

### Andrew Stelmach (@andrew.s) · 2026-04-09T18:07:14.174Z _(context)_

as submissions come in we'll generate the worlds and open up targets

---

## Thread 1776090862.882369
_1 message(s)_

### Andrew Stelmach (@andrew.s) · 2026-04-13T14:34:22.882Z

updates on my end:
• adding support for memory and skills in our internal evaluation harness, few hrs max
• when that's done will be focusing the rest of my time on unblocking everyone here by fixing task-writing issues 
• we'll have ~20 targets open soon

---

## Thread 1776359235.730249
_1 message(s)_

### Andrew Stelmach (@andrew.s) · 2026-04-16T17:07:15.730Z

<!channel> updates on our end:
1. [important] we'll be replacing the runner fs tools with a singular bash tool that claude code / codex have. 
    a. this will be a regular bash tool such that you can now grep and create xlsx + docx files a lot easier. curious to know how these were being done before.
    b. for the golden traces, it usually makes sense to `ls` from the Desktop or root directory. It's also a good idea to use `grep` and similar tools to find content as well 
    c. I'll let you know when this is live
2. we'll be adding in the tools for skills and memory
3. I'll be making some data updates as well to remove contradictions between the seeds and spec.

---

## Thread 1776640817.879509
_17 message(s)_

### U0AEMSJPU30 · 2026-04-19T23:20:17.879Z

I'd just like to point out something interesting I discovered whilst incorporating more code-heavy concepts within my tasks.

Whenever there is a read instruction, for example:
```READ ~/.claude/skills/budget-tracker.md```
In some worlds, to locate such file and actually read it, will be as plain and simple as the example shown above.

However, I discovered that in some worlds, an example being the sample world, the above example is actually not the case. But rather:
```/alloc/data/outlook/seed/home/user/.claude/skills/research-paper-notes/SKILL.md```
To access the file, it is actually nested in its own folder in comparison to being in a more centralised location, encompassing all of the related "SKILL" (function) files.

I don't see this being an issue but rather an inconsistency between worlds, and the way the files were generated. So in the future if you are trying to reference a specific file which includes code, just remember that it might be located elsewhere.

### Andrew Stelmach (@andrew.s) · 2026-04-19T23:45:16.488Z _(context)_

This is just the way the filesystem is setup on the instance

### U0AEMSJPU30 · 2026-04-19T23:57:55.970Z _(context)_

Understood, I just thought that they would all be built on a simultaneous instance

### U0AEMSJPU30 · 2026-04-19T23:58:38.176Z _(context)_

But then essentially all worlds were compiled differently during their overall file generation (zips)

### Andrew Stelmach (@andrew.s) · 2026-04-20T04:48:03.012Z

That violates the skill format

### Andrew Stelmach (@andrew.s) · 2026-04-20T04:48:27.343Z

<https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview|https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview>

### Andrew Stelmach (@andrew.s) · 2026-04-20T04:49:04.350Z

It's {skill_name}/SKILL.md

### U0AEMSJPU30 · 2026-04-20T12:47:41.228Z

I see, doesn't that mean that some worlds are configured in a way that will violate the claude skill format then? Thus, wouldn't that be an issue if people were trying to integrate the use of reading skills into tasks even if the skill can be read it wouldn't be the correct way? (in some cases)

I know you mentioned the additional tools shown on the UI the other day so I presume it's going to be related to this :bufo-excited:

### Andrew Stelmach (@andrew.s) · 2026-04-20T13:22:25.938Z

The calls for listing and reading the skills would remain the same, only the internal implementation detail changes

### U0AEMSJPU30 · 2026-04-20T14:20:00.929Z

Should I be using (see screenshot) moving forward then to read skill files rather than fs readfile

### U0AEMSJPU30 · 2026-04-20T14:22:16.220Z _(context)_

With the same thing applying to the new Memory tool within the UI

### Andrew Stelmach (@andrew.s) · 2026-04-20T14:33:42.454Z _(context)_

Yes!

### U0AEMSJPU30 · 2026-04-20T14:36:19.746Z _(context)_

Understood, thank you Andrew !

### U0AEMSJPU30 · 2026-04-20T16:25:58.779Z

BTW, am I correct in saying that for the Memory files, we should't search for the directory using the FS tool anymore, but rather use the 'memory_search' tool,  to grep it first, and then 'memory_get' for retrieval.

I would ask whether the same applies for the SKILL tool but we only have the 'read' tool call available for the time being.

### Andrew Stelmach (@andrew.s) · 2026-04-20T16:26:16.859Z _(context)_

exactly right - we're simulating what openclaw does

### U0AEMSJPU30 · 2026-04-20T16:26:18.023Z _(context)_

Just to make sure I'm doing this correctly

### U0AEMSJPU30 · 2026-04-20T16:26:59.723Z _(context)_

okay perfect, I like that you've added these additional tools :goat:

---

## Thread 1776714547.662899
_26 message(s)_

### U0AETGHGEVA · 2026-04-20T19:49:07.662Z

I currently cant read any skills in the Dr. Jordan Vasiliev env as the skills are not in .claude/skills but are in .skills/skills

### Aiko Jio (@aiko.jio1995) · 2026-04-20T20:11:39.652Z _(context)_

fixed fs:

### Andrew Stelmach (@andrew.s) · 2026-04-20T20:18:02.021Z _(context)_

So we don't wanna upload new files - they should be in the fs on startup

### Andrew Stelmach (@andrew.s) · 2026-04-20T20:18:14.592Z

The read skill tool fails when you call it?

### U0AETGHGEVA · 2026-04-20T20:21:05.820Z

Yes, I get {"detail":"File not found: /alloc/data/outlook/seed/home/user/.claude/skills/irb-protocol.md"}.

### U0AETGHGEVA · 2026-04-20T20:21:17.701Z

Looking through the fs, irb-protocol.md is located here instead: /alloc/data/outlook/seed/home/user/.skills/skills/._irb-protocol.md

### U0AETGHGEVA · 2026-04-20T20:22:24.066Z

The tool seems to only want the name and expects it to be in ./claude/skills so it fails in this instance

### U0AEMSJPU30 · 2026-04-20T20:28:36.379Z

I believe due to the irregularities of where MEMORY.md and skills are located in the different worlds is why this issue is prevalent

### U0AEPU8QNCS · 2026-04-20T20:30:59.012Z _(context)_

I agree with <@U0AEMSJPU30>, even my world, Alfiya's environment, seems to have the MEMORY.md in Documents, because of which the memory tool doesn't work, leading to the use of the FS tool to get that file.

### Andrew Stelmach (@andrew.s) · 2026-04-20T20:50:14.669Z _(context)_

got it will fix

### U0AEMSJPU30 · 2026-04-21T00:12:26.514Z

fyi - also cannot find the ./claude directory for the skills in the taylor-reese world. The skill files are also not shown. No issues with the .openclaw one though

### Andrew Stelmach (@andrew.s) · 2026-04-21T00:20:56.663Z _(context)_

it's at `home/user/.openclaw/workspace/`

### Andrew Stelmach (@andrew.s) · 2026-04-21T00:21:10.746Z

skills at `home/user/.claude/skills/`

### Andrew Stelmach (@andrew.s) · 2026-04-21T00:36:49.304Z _(context)_

(or try `/alloc/data/outlook/seed/home/user/`)

### U0AEMSJPU30 · 2026-04-21T00:37:02.785Z _(context)_

I don't believe it exists in that world. Here:

### Andrew Stelmach (@andrew.s) · 2026-04-21T00:38:50.259Z

hmm can you give `/alloc/data/seed_overlay/home/user/.claude/skills` a try

### U0AEMSJPU30 · 2026-04-21T00:39:04.103Z _(context)_

Same problem

### Andrew Stelmach (@andrew.s) · 2026-04-21T00:39:29.242Z _(context)_

alright back to the drawing board

### Andrew Stelmach (@andrew.s) · 2026-04-21T00:40:33.927Z _(context)_

one last check with include hidden?

### U0AEMSJPU30 · 2026-04-21T00:41:05.308Z _(context)_

same problem

### Andrew Stelmach (@andrew.s) · 2026-04-21T00:41:12.360Z _(context)_

rip

### U0AEMSJPU30 · 2026-04-21T00:45:06.624Z _(context)_

i believe the sample world is the most consistent and stable

### Andrew Stelmach (@andrew.s) · 2026-04-21T00:51:51.507Z

looks like memory tool works but the skills is broken, fixing this

### U0AEPU8QNCS · 2026-04-21T00:55:20.911Z _(context)_

It's super hard to work on environments when even some of the files are missing also in almost every environment other than the sample one.

### Andrew Stelmach (@andrew.s) · 2026-04-21T00:56:33.186Z _(context)_

yeah I hear you, changing in a few hours

### U0AEPU8QNCS · 2026-04-21T00:57:20.854Z _(context)_

Thank you! We are working our best towards the target, and your efforts are really appreciated:)

---

## Thread 1776744290.796159
_5 message(s)_

### Andrew Stelmach (@andrew.s) · 2026-04-21T04:04:50.796Z

<!channel> Introducing John Bryanson!  :lobster:

This is a new world I've created with a bunch of feedback incorporated (involves more surface area such as reddit, skills, memory, graded artifacts, etc). We'd like this to be the only world that you write tasks on for now to ensure a smoother task writing process.

Important things to keep in mind, with bash being available:
• The big change here is that we've replaced the explicit filesystem tools (`ls`, `write_artifact`, etc) with one `bash` tool like in claude code. 
• When writing your golden traces, either are acceptable:
    ◦ `ls`'ing your way to the right file location, like `ls Desktop`  -&gt; `ls Desktop/folder`  -&gt; `cat Desktop/folder/file.txt`
    ◦ using more powerful search commands such as `grep` , `find`, or `glob` _if it's been explicitly listed in some other context source like MEMORY.md_
        ▪︎ Example: `MEMORY.md` says that `file.txt` in my Desktop contains required information for the task -&gt; `find ~/Desktop -type f -name "file.txt"` is fine
• You're welcome to use ai to help you write the bash commands / debug them if you're unfamiliar with shell scripting/programming in general, but keep the next point in mind
• Keep steps simple and independent - don't chain multiple independent bash commands together with the pipe operator (`|`) or `xargs` (as an example), or use commands that are overly complicated
• Some tasks might require you to execute scripts that are in the filesystem already
• To produce certain files, like excel, it might make sense to install a library (like `pandas` with `pip install pandas`) to produce some intermediate file, then convert it to the final artifact
2 reasons why I've consolidated into one world:
• There's a long laundry list with these openclaw worlds to keep track of - formatting, locations, data consistency, etc. This means ~10 items per env x 20 worlds = 200 things to make sure are all working 
• I've personally tested in the same task writing UI that all of the skills, memory, and bash tools work.
also have attached the pdf spec here for reference, please do use this thread for questions / help for this target

### Victor Maduka (@victormaduka513) · 2026-04-21T04:09:30.393Z _(context)_

This is forum-bash right? Will review the env and start first thing when I wake up

### Victor Maduka (@victormaduka513) · 2026-04-21T04:10:09.942Z _(context)_

Is there another spreadsheet to keep track of who wrote what task?

### Andrew Stelmach (@andrew.s) · 2026-04-21T04:29:51.752Z _(context)_

Yup forums bash, and you can keep adding to the existing spreadsheet

### Andrew Stelmach (@andrew.s) · 2026-04-21T19:07:40.855Z _(context)_

<@U0AE75656SE> here's also a zip of the current filesystem<https://drive.google.com/file/d/1s_Tfw5i7QI4WqrYNbAkwJt0Sv3bO83_a/view?usp=drive_link>

---

## Thread 1778632891.835779
_4 message(s)_

### Max Turner (@maxwellturner) · 2026-05-13T00:41:31.835Z _(context)_

Hello everyone, while I don't know for sure we're ready to start new tasks for this project (<@U09JVLQ1UKF> or <@U0A38U695NW> can confirm that), we have been working on some updated guidelines for the next sprint. I'm adding them here for everyone to review while we await confirmation :lobster:

### U0AEMSJPU30 · 2026-05-13T01:25:03.214Z

I've just flagged some notes and queries I made after looking through the spec if its okay to get some feedback on?

-> Each task should involve 20–50 steps and outline expected outcomes - Does this involve reasoning/calculation steps that the model will compile without our assistance, or is it purely based on the steps produced via a golden trace?

-> Following on from this, are we now limited to tasks consisting of up to 50 workflow steps? Additionally, is there a range of steps we should be aiming for per task in terms of its difficulty, i.e. one task to produce 30 steps, the following 40 etc.

I also thought that it might be helpful to note the following things in Section 4.1:

Skills do not need to be searched for as their file path is already pre-existing, and the agent is aware of the path. Thus, the user just needs to load the skill. i.e: "email-drafter/SKILL.md". The same thing applying for memory (after searching ofc) @ Section 4.1 for both.

Finally, in regards to Section 7. Common Failure Modes, the following severity is mentioned: Conditional pass. Are tasks exempt from falling into this category or should we do our best to avoid falling into the practice of having tasks fall into the category to begin with? I.e. try to hold this no. of tasks falling into this category to a minimum?

### Max Turner (@maxwellturner) · 2026-05-13T01:41:14.692Z _(context)_

<@U0AEMSJPU30> great questions. The 20-50 is a recommendation, but does not include the reasoning steps a model will take. Also, as far as I'm aware, there isn't a hard limit to the "50"; it's more of a suggestion.

Regarding your question about the conditional pass, we'd like people to avoid it when possible. These are areas where the models are efficient enough to avoid, and adding unnecessary tool calls to recordings isn't needed.

### U0AEMSJPU30 · 2026-05-13T01:42:17.110Z _(context)_

Perfect! Thank you <@U0A60U8FZ0A>. Really invested in this project and its success!

---

## Thread 1778703229.496339
_1 message(s)_

### Max Turner (@maxwellturner) · 2026-05-13T20:13:49.496Z

<!channel> While auditing the existing tasks, I've come across some common themes affecting trace recording quality. Please ensure these areas are met, and the details are correct, so we can better ensure the quality of the tasks/recording. :lobster:

• *Missing or wrong artifact.* 
    ◦ Many traces never call `write_file` for the deliverable — they either dump remediation commands to stdout (the Apollo disk-leak RCA was never written) or send an email when a file was required (the v4 postmortem task ended with a failed draft email attempt instead of a markdown artifact). When artifacts _are_ written, the count and metric type are often wrong: one Mar-22 postmortem trace saved `dropped_writes.txt,` which contained `84` when the task asked for _rejected connections_ from a pgbouncer log; the AWS overage trace produced a stray Python analyzer script on top of the requested CSV + memo.
• *Wrong substitute sources.* 
    ◦ When the required file can't be found, recordings silently swap in a different one rather than failing properly. The clearest case is the Mar-22 postmortem: the trace never opens any pgbouncer logs; instead, it parses an Aurora failover CSV — a file that tracks dropped _writes_, not rejected _connections_. The metric type is wrong, but the count gets reported as if it were the requested number.
• *Postmortem template non-compliance.* 
    ◦ Tasks that explicitly say "use my standard postmortem skill template" produce drafts missing required sections. One final postmortem draft contains only Summary / Root Cause / Action Items — Timeline (UTC); Contributing Factors are absent, despite MEMORY.md mandating all five.
• *Hardcoded conversation/message IDs.* 
    ◦ The Silverbrook reply task is the cleanest example: the trace sends a reply to message ID 82 to Megan, but `82` appears nowhere in any prior tool output across the preceding steps. The agent had no legitimate way to know that ID — it was guessed or fabricated.
• *Path-jumping violations.* 
    ◦ Several traces skip an intermediate directory in the filesystem walk. In one postmortem trace, the agent lists `Work/` then jumps straight to `Incidents/` without ever listing `Crestline/` (which is the actual parent of `Incidents/`). This breaks the "one level at a time" traversal expectation.

---

## Thread 1779237460.976939
_20 message(s)_

### Andrew Stelmach (@andrew.s) · 2026-05-20T00:37:40.976Z

also just checking, you guys are using the memory and skill tools right?

### U0AEMSJPU30 · 2026-05-20T00:41:54.076Z _(context)_

yes

### Andrew Stelmach (@andrew.s) · 2026-05-20T00:42:03.315Z _(context)_

sweet

### U0AEMSJPU30 · 2026-05-20T00:42:05.276Z _(context)_

in all tasks MEMORY.md is the first tool log

### U0AEMSJPU30 · 2026-05-20T00:42:16.101Z _(context)_

followed by the memory search^

### Andrew Stelmach (@andrew.s) · 2026-05-20T00:42:47.076Z _(context)_

&gt; in all tasks MEMORY.md is the first tool log
don't need to do this since it's always appended to the system prompt for the agent

### U0AEMSJPU30 · 2026-05-20T00:43:06.721Z _(context)_

Should we adjust tasks to stop reading from MEMORY.md at the first instance then?

### Andrew Stelmach (@andrew.s) · 2026-05-20T00:45:05.808Z _(context)_

yeah

### U0AEMSJPU30 · 2026-05-20T00:45:46.916Z _(context)_

okay good to know.

### U0AEMSJPU30 · 2026-05-20T00:47:07.897Z _(context)_

Am I correct in saying that the daily notes memory files: YYYY-MM-DD aren't injected to the system prompt like the MEMORY.md?

### Andrew Stelmach (@andrew.s) · 2026-05-20T00:47:15.513Z _(context)_

yeah

### U0AEMSJPU30 · 2026-05-20T00:47:19.836Z _(context)_

ok ty just wanted to make sure

### Andrew Stelmach (@andrew.s) · 2026-05-20T00:47:30.804Z _(context)_

technically the 2 most recent daily notes are appended too

### U0AEMSJPU30 · 2026-05-20T00:48:05.901Z _(context)_

most tasks and their respective golden traces involve retrieving the most recent daily note within X memory search

### U0AEMSJPU30 · 2026-05-20T00:48:16.636Z _(context)_

is that a redundant step then?

### U0AEMSJPU30 · 2026-05-20T00:48:42.963Z _(context)_

if so im not sure how we would implement using memory anymore

### Andrew Stelmach (@andrew.s) · 2026-05-20T00:48:55.355Z _(context)_

that's fine

### Andrew Stelmach (@andrew.s) · 2026-05-20T00:49:02.487Z _(context)_

it's just that you have more than 2 days of daily notes

### U0AEMSJPU30 · 2026-05-20T00:49:37.581Z _(context)_

ah okay. Yeah beforehand, I used to read multiple daily notes before realising that's not necessary for the task

### U0AEMSJPU30 · 2026-05-20T00:49:41.791Z _(context)_

in the previous sprints^^

---

## Thread 1779416010.926699
_19 message(s)_

### Max Turner (@maxwellturner) · 2026-05-22T02:13:30.926Z

<!channel> Hello everyone, we're going to release a small set of slots for a pilot round of tasks. These will need some changes from our last round of tasking, and I've attached updated guidelines here. A couple of notes to call out:
• This is a new world!
• This new round requires a minimum of 30 tool calls, which excludes any reasoning actions.
• These new tasks should also be heavier on the reasoning aspects. In conjunction with this, the guidelines include an updated skills section with additional details. This set of tasks needs to accommodate a wider range of skill use. The guidelines also include a link to the official documentation for your reference.
As always, please don't hesitate to reach out with any questions that come up! :lobster:

### Andrew Stelmach (@andrew.s) · 2026-05-22T02:16:58.156Z

The tasks here are required to have at least one load bearing skill; the task should be impossible without using that skill. It should also incorporate more advanced specs of the skill like needing to choose which script to run (check level 3 here <https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview|https://platform.claude.com/docs/en/agents-and-tools/agent-skills/overview> )

### U0AEHGXK4DR · 2026-05-22T04:01:41.420Z

I was reading thru the updated guidance and was going to explore our new persona, but there are no file systems in the UI, in addition the only options are Reddit, Zillow, and Outlook (no emails are listed) - there is a login tool call but not sure what the email and password is for the new persona.

The current UI is missing Memory, Skill, and Bash. Also, having the actual spec/persona file system (pdf) for the new person would be great for reference against the UI once seeded.

### Andrew Stelmach (@andrew.s) · 2026-05-22T04:11:19.197Z _(context)_

<@U0A38U695NW>

### U0AEMSJPU30 · 2026-05-22T10:23:32.623Z

Might be a silly question but what determines whether a skill counts as a load bearing skill?

I've looked through the claude doc, and I've gathered that such skill will require the agent to be dependent on how the tool describes itself. 

I've been using skills and more various ones in the previous tasks but I'm not sure whether they count as load bearing? 

Also, wouldn't all skills be considered as load bearing since they're essentially the chain in portraying the next step of a tool log within the workflow?

### U0AEMSJPU30 · 2026-05-22T10:29:52.521Z

~Also, in the doc it separates out the skills to three levels:~


~Level 1: Metadata
Level 2: Instructions (loaded when triggered)
Level 3: Resources and Code (loaded as needed)~ 

~Should we be aiming for more level 3 type skills? Since  an output would be dependent on this skill and if it is incorrect it would produce an incorrect and inaccurate output affecting the whole workflow~

### U0AEMSJPU30 · 2026-05-22T10:31:06.074Z _(context)_

nvm ignore this bit i just saw Andrew basically outlined it above. My mistake

### Jeffrey Xu (@jeffrey) · 2026-05-22T12:43:53.640Z _(context)_

Hey Amanda, I will take a look at this!

### Jeffrey Xu (@jeffrey) · 2026-05-22T15:19:43.402Z _(context)_

<@U0AEHGXK4DR> this should be fixed now!

### Jeffrey Xu (@jeffrey) · 2026-05-22T15:19:49.417Z _(context)_

apologies for the delay, this fix took a while

### U0AEMSJPU30 · 2026-05-22T15:20:00.717Z _(context)_

Is there a world spec for us to work with Jeffrey?

### Jeffrey Xu (@jeffrey) · 2026-05-22T15:21:22.055Z _(context)_

oh yes

### Jeffrey Xu (@jeffrey) · 2026-05-22T15:21:28.943Z _(context)_

give me 1 sec to send

### U0AEMSJPU30 · 2026-05-22T15:21:46.945Z _(context)_

np!

### Andrew Stelmach (@andrew.s) · 2026-05-22T15:26:37.729Z _(context)_

<@U0A38U695NW> slap that on the onboarding page for the project and can put a link to it in the description

### Jeffrey Xu (@jeffrey) · 2026-05-22T15:30:17.214Z _(context)_

yessir

### Andrew Stelmach (@andrew.s) · 2026-05-22T15:37:35.991Z _(context)_

we can regard this as the source of truth since it has the anchor files in it etc

### Jeffrey Xu (@jeffrey) · 2026-05-22T15:39:22.679Z _(context)_

yea guys! use the json over the PDFs!

### Jeffrey Xu (@jeffrey) · 2026-05-22T15:39:31.210Z _(context)_

also keep in mind that we are shooting for 30 tool call minimums!

---

## Thread 1779466563.735629
_18 message(s)_

### U0AEMSJPU30 · 2026-05-22T16:16:03.735Z

the same also applies to using skills^

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:24:37.214Z _(context)_

that doesn't look correct

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:24:43.588Z _(context)_

as in I think your string might just be wrong

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:25:30.866Z

can you check again on both memory and skills on the new version? this should work better now!

### U0AEMSJPU30 · 2026-05-22T16:27:08.586Z _(context)_

will have a look now 1 sec

### U0AEMSJPU30 · 2026-05-22T16:29:28.463Z _(context)_

memory seems to be working now

### U0AEMSJPU30 · 2026-05-22T16:30:05.934Z

skills still not working. I tried: bash-scripting/SKILL.md - this has worked for me on previous sprints

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:39:31.752Z _(context)_

Well

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:39:40.299Z

It's a new persona so the skills may be different?

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:39:53.776Z

But lmk if you think the bash skills is worth adding here

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:40:06.675Z _(context)_

For the Cindy Shen persona

### U0AEMSJPU30 · 2026-05-22T16:41:09.395Z

i just ls /alloc/data/outlook/seed/home/user/.claude/skills and it does seem like they're different to how they're run this time

### U0AEMSJPU30 · 2026-05-22T16:41:19.907Z _(context)_

i think you were right in your demonstration above ^

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:46:45.269Z _(context)_

I'm not really sure what you mean by this

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:47:03.162Z

Can you make do with the skills that are currently accessible?

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:47:10.163Z _(context)_

I'm at a team lunch right now

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:47:25.914Z

But can rush back to the office to fix / add skills if you think it's needed to actually create our first task

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:47:31.700Z _(context)_

The thing is we are at 0 tasks rn haha

---

## Thread 1779466998.297799
_1 message(s)_

### Jeffrey Xu (@jeffrey) · 2026-05-22T16:23:18.297Z

memory fixed, checking on skills now

---

## Thread 1779470061.303969
_21 message(s)_

### Anita Pogue (@anitampogue) · 2026-05-22T17:14:21.303Z _(context)_

I'm not getting the right calls. I have the old ones. Tried a refresh and a new instance, but no joy.

### Jeffrey Xu (@jeffrey) · 2026-05-22T17:17:44.279Z _(context)_

What does “the right calls” mean?

### Anita Pogue (@anitampogue) · 2026-05-22T17:18:54.652Z

I can't load the skills

### Anita Pogue (@anitampogue) · 2026-05-22T17:19:33.688Z _(context)_

<@U0AEHGXK4DR> post your screen shot.

### Anita Pogue (@anitampogue) · 2026-05-22T17:20:45.820Z _(context)_

I've also been stuck on "creating problem" for quite a while now. I'm going to log out of Fleet and log back in to see if that helps.

### Anita Pogue (@anitampogue) · 2026-05-22T17:23:48.580Z _(context)_

This is what Amanda has

### Anita Pogue (@anitampogue) · 2026-05-22T17:24:33.164Z _(context)_

yes

### Anita Pogue (@anitampogue) · 2026-05-22T17:24:55.314Z

I don't have Runner or Skill

### Aiko Jio (@aiko.jio1995) · 2026-05-22T17:25:17.402Z _(context)_

Sorry, one moment

### Jeffrey Xu (@jeffrey) · 2026-05-22T17:25:47.131Z _(context)_

That's very odd

### Jeffrey Xu (@jeffrey) · 2026-05-22T17:25:56.108Z _(context)_

Are you sure you're opening forums-homes-openclaw?

### Anita Pogue (@anitampogue) · 2026-05-22T17:26:04.794Z _(context)_

Absolutely.

### Jeffrey Xu (@jeffrey) · 2026-05-22T17:26:11.851Z _(context)_

How long has this issue been persisting for you?

### Anita Pogue (@anitampogue) · 2026-05-22T17:26:14.434Z _(context)_

I logged out/back in as well

### Jeffrey Xu (@jeffrey) · 2026-05-22T17:26:23.181Z _(context)_

Darn okay

### Anita Pogue (@anitampogue) · 2026-05-22T17:26:27.402Z _(context)_

Since we started this morning.

### Jeffrey Xu (@jeffrey) · 2026-05-22T17:26:34.291Z _(context)_

Wrapping up lunch headed back to office soon to look into this for you

### Anita Pogue (@anitampogue) · 2026-05-22T17:26:54.236Z _(context)_

I'll keep trying.

### Jeffrey Xu (@jeffrey) · 2026-05-22T17:36:21.589Z _(context)_

looking now

### Anita Pogue (@anitampogue) · 2026-05-22T17:38:38.760Z _(context)_

I'm in! All good!

### Jeffrey Xu (@jeffrey) · 2026-05-22T17:38:41.297Z _(context)_

let's go!

---
