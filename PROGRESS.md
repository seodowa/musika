# Progress

## 2026-11-19 · Project setup and backend skeleton

- Done: filled `AGENTS.md` placeholders (project, stack, commands, generated paths, branch rule). Added `DECISIONS.md`, `OPEN-QUESTIONS.md`, this file. Scaffolded `backend/` (`pyproject.toml`, `.python-version` 3.12, `app/main.py` with `GET /health` and API docs disabled, `tests/test_health.py`, `.env.example`, `.gitignore`).
- Verified: `cd backend && uv run pytest` 2 passed. `uv run ruff check` and `uv run ruff format --check` clean.
- Not done / known issues: `npx tsc --noEmit` fails with 3 errors, all in Expo template files (`animated-icon.web.tsx`, `app-tabs.web.tsx`, `constants/theme.ts`) that the planned UI replaces. `npx expo lint` not run because it installs ESLint on first use. App test runner (`jest-expo`) not added yet.
- Next: add `jest-expo` and the first app component with its test: a device check that `music-metadata` parses tags under Metro and Hermes.
- Blocked on: nothing.
