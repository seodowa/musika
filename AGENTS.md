# AGENTS.md

> Instructions for AI coding agents (Claude Code, Codex, Cursor and others) working in this repository.
> Keep this file short. Detail lives in the linked files. Fill in every `<…>` placeholder and delete what doesn't apply.

---

## 1. Project

<2–3 sentences: what this is, who uses it, what matters most (e.g. "offline-first field app; reliability beats features").>

- **Stack:** <language, framework, versions pinned in package.json / build files>
- **Key directories:** <src/…, tests/…, docs/…, generated/ (never edit by hand)>

## 2. Commands

Run these exactly. Don't guess alternatives.

| Task | Command |
|---|---|
| Install | `<…>` |
| Run locally | `<…>` |
| Type-check | `<…>` |
| Lint / format | `<…>` |
| All tests | `<…>` |
| One test file | `<…>` |
| Build | `<…>` |

## 3. Rules to follow

Read the relevant file before working in that area:

- **`ENGINEERING_PRACTICES.md`**: how code is designed, written, tested and reviewed (DRY, KISS, YAGNI, testing, design before coding, reviews).
- **`SECURITY.md`**: security defaults for every project; apply the platform sections that match this project.
- <Project-specific docs, e.g. `docs/ARCHITECTURE.md`, `APPROVAL_GATE.md`.>

**Order of authority** when sources disagree:
1. <Project source of truth, e.g. a shared engine or spec, if any>
2. This file and the project's own docs
3. `DECISIONS.md` (newest wins)
4. `SECURITY.md` and `ENGINEERING_PRACTICES.md`

Exception: nothing lower in the list may quietly weaken `SECURITY.md`. If a rule would lower security, stop and flag it. If you can't resolve a conflict, stop and ask. Never guess a rule.

## 4. Boundaries

**Always**
- Read the surrounding code, tests and docs before changing anything.
- Run type-check, lint and the relevant tests before saying a task is done.
- Keep changes small and focused on what was asked.

**Ask first**
- Adding, removing or upgrading a dependency.
- Changing a public API, database schema or migration, auth, or build/release config.
- Deleting files, or changes spanning many files or modules.
- Anything the docs don't cover.

**Never**
- Commit secrets, credentials, `.env` files or real customer data.
- Push, merge, release, deploy or publish updates unless explicitly told to.
- Edit generated or vendored code (<paths>).
- Disable, skip or delete failing tests to make a build pass.
- Rewrite shared git history or run destructive commands (`rm -rf`, `DROP`, `reset --hard`) without confirmation.

## 5. Continuity across sessions

Agents don't remember previous sessions. The repository does. **Nothing important lives only in a chat.**

**At the start of every session**, read in this order:
1. `PROGRESS.md`: where the last session stopped and what's next.
2. `DECISIONS.md`: dated decisions that change behaviour.
3. `OPEN-QUESTIONS.md`: things waiting on a human. Don't build on an unanswered question.
4. `git log --oneline -10` and `git status`, to see the actual state.

**At the end of every session** (or before context runs low), update `PROGRESS.md` and commit it with the work:

```markdown
## <YYYY-MM-DD> · <short title>
- Done: <what changed, with file paths>
- Verified: <commands run and results>
- Not done / known issues: <honest list>
- Next: <the single most useful next step>
- Blocked on: <question, or "nothing">
```

Newest entry at the top. Trim entries older than ~10 into a short summary so the file stays readable.

**Decisions:** any choice that changes behaviour goes in `DECISIONS.md`: date, decision, reason, who made it.
**Questions:** anything needing a human goes in `OPEN-QUESTIONS.md` rather than being guessed.

## 6. Workflow

1. **Understand:** restate the task in one or two sentences; check the continuity files.
2. **Plan:** for non-trivial work, list the files to touch, the approach and the risks before coding. Ask if anything is unclear.
3. **Implement:** small steps, following existing patterns.
4. **Verify:** type-check, lint, tests. Add or update tests for new behaviour and bug fixes.
5. **Review:** read your own diff as a reviewer would, including against `SECURITY.md`.
6. **Record:** update `PROGRESS.md` (and `DECISIONS.md` if needed), then commit.

## 7. Git

- Branch: `<type>/<short-description>` (e.g. `fix/login-timeout`).
- Commits: small, each leaves the build green. Imperative summary ≤ 72 chars, then *why* if not obvious. <Or: Conventional Commits.>
- One logical change per commit or PR. Don't mix refactors with behaviour changes.

## 8. Reporting back

End every task with a short summary:
- **What changed** (files, one line each)
- **How it was verified** (commands and results)
- **What wasn't done or tested**, and why
- **Risks or follow-ups**, and anything added to `OPEN-QUESTIONS.md`

Be honest. "I didn't run the end-to-end tests" beats an implied "all good".

## 9. Keeping this file useful

- When an agent makes the same mistake twice, add one line here that prevents it.
- Put area-specific rules in a nested `AGENTS.md` inside that folder; the closest file applies.
- Don't repeat what the formatter or linter already enforces.
