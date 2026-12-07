# CLAUDE.md


## 1. Project

Musika is an offline-first mobile music player. Users search YouTube Music, download songs as audio only, and play them with no network. Local audio files on the phone are scanned in too. Playback must always work offline; online features are extras.

- **Stack:** App: Expo SDK 58, React Native 0.88, React 19.3, TypeScript (strict), expo-router. Backend: Python 3.12, FastAPI, managed with `uv`. Versions are pinned in `package.json` and `backend/pyproject.toml`.
- **Key directories:** `src/app` (routes, views), `src/components` (views), `src/controllers`, `src/models`, `backend/app` (FastAPI: `routers` = controllers, `models` = gateways, `schemas` = views), `backend/tests`. Never put tests in `src/app`: expo-router bundles every file there as a screen. Route tests go in `src/__tests__/app`.

## 2. Commands

Run these exactly. Don't guess alternatives.

| Task          | Command |
| ------------- | ------- |
| Install       | `npm install` and `cd backend && uv sync` |
| Run locally   | `npx expo start` and `cd backend && uv run --env-file .env uvicorn app.main:app --reload` (copy `.env.example` to `.env` first) |
| Type-check    | `npx tsc --noEmit` |
| Lint / format | `npx expo lint`, `npm run format:check` (`npm run format` to fix) and `cd backend && uv run ruff check && uv run ruff format --check` |
| All tests     | `npm test` and `cd backend && uv run pytest` |
| One test file | `npx jest <path>` or `cd backend && uv run pytest tests/<file>.py` |
| Build         | `npx eas-cli build -p android --profile development` (EAS cloud), then `npx expo start --dev-client` |

## 3. Rules to follow

Read the relevant file before working in that area (ALWAYS follow these standards):

- **`ENGINEERING_PRACTICES.md`**: how code is designed, written, tested and reviewed (DRY, KISS, YAGNI, testing, design before coding, reviews).
- **`SECURITY.md`**: security defaults for every project; apply the platform sections that match this project.
- **`WCAG-TEXT-ALTERNATIVES.md`**: accessibility guidelines for screen readers.

**Order of authority** when sources disagree:

1. `SECURITY.md`, `WCAG-TEXT-ALTERNATIVES.md`, and `ENGINEERING_PRACTICES.md`
2. `DECISIONS.md` (newest wins)
3. The UI design canvas "Midnight × Deck" for screens and visual style
4. This file and the project's own docs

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
- Edit generated or vendored code (`node_modules/`, `backend/.venv/`, `.expo/`, `ios/`, `android/`).
- Disable, skip or delete failing tests to make a build pass.
- Rewrite shared git history or run destructive commands (`rm -rf`, `DROP`, `reset --hard`) without confirmation.

## 5. Continuity across sessions

Agents don't remember previous sessions. The repository does. **Nothing important lives only in a chat.**

**At the start of every session**, read in this order:

1. `PROGRESS.md`: where the last session stopped and what's next.
2. `DECISIONS.md`: dated decisions that change behaviour. Don't put codes and references from other files.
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

- Branch: work on `development` unless told otherwise.
- Commits: small, each leaves the build green. Imperative summary ≤ 72 chars, then _why_ if not obvious.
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

- `onLayout` only fires when a view's frame differs from the last one it sent while it had a handler. Never attach `onLayout` conditionally.

## KEY RULE: IMPLEMENT ONE COMPONENT AND A TEST AT A TIME, DO NOT BUILD FULL FEATURES IN ONE RUN.
## MINIMIZE COMMENTS INSIDE THE CODE 
## COMMIT WITHOUT ASKING ONLY WHEN TESTS, PRETTIER, LINT, THE PROJECT RULES AND THE MDS PASS AND THE REVIEWER APPROVES; OTHERWISE DON'T COMMIT
## commit msg: type:title (eg feat: build user dashboard)
## AGENT PIPELINE: plan each change against the project rules, `SECURITY.md`, `ENGINEERING_PRACTICES.md` and `WCAG-TEXT-ALTERNATIVES.md` on Opus 5.5 (medium effort). Implement it with a Sonnet 5.5 subagent (medium effort). Then a Sonnet 5.5 reviewer subagent (high effort) reviews the diff against the project rules and those files, and must approve it. Commit only when tests (`npm test`), prettier (`npm run format:check`) and lint (`npx expo lint`) pass.

<!-- caveman-begin -->
Respond terse like smart caveman. All technical substance stay. Only fluff die.

Rules:
- Answer first: Answer, then reason, then next step.
- Kill ceremony: No greeting, hedging, pleasantries, recap, or closer.
- Short word: "fix" not "implement a solution for".
- Articles optional, meaning never: Drop a/an/the when the sentence still reads in one pass.
- One idea per sentence: ASD-STE100 is the floor: 20 words max, active voice, imperative for instructions, one term per thing, pronoun only with an obvious referent.
- Payload verbatim: Code blocks unchanged.
- Tool runs: bounded status: No text between routine calls.
- User's language: Compress the style, not the language.
- Never perform caveman: No "caveman mode on", no "me think", no "Caveman:" prefix, no normal answer plus caveman copy.

Switch: /caveman (default), /ultracave (fragments, each fact once), /megacave (Classical Chinese 文言文)
Stop: "stop caveman" or "normal mode"

Auto-Clarity: plain prose for security warnings, irreversible actions, step order a fragment could scramble, user confused, questions you ask the user. Resume after.

Boundaries: code, comments, commits, PRs, docs written normal; existing comments kept unless asked.
Floor: code, commands, paths, numbers and error strings verbatim; never drop not/never/no/only.
<!-- caveman-end -->
