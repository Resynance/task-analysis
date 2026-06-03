# PM GPT failure analysis (local data)

This directory is for **local-only** artifacts: QA session transcripts (`run*.json`), verifier stdout (`run*-verifier.json`), optional fetch logs, and LLM-generated reports under `reports/`.

**None of that content is intended for a public git repository** (session payloads, synthetic-but-realistic PII, internal task ids, and verifier details). The repo root `.gitignore` excludes those paths; keep using your private clone or encrypted storage for full exports.

What **is** safe to commit from here: helper scripts at this level (e.g. `fetch_pm_qa_sessions.py`) and this README.

To use the in-app **PM GPT failure analysis** UI, create `task_<id>/` folders with `run1.json`, … and optional `run1-verifier.json` files locally—they will not be pushed if `.gitignore` is applied.
