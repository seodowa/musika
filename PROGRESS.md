# Progress

## 2026-11-19 · Android development build

- Done: added `expo-dev-client`. Set `com.seodowa.musika` in `app.json` and linked the EAS project `@seodowa/musika` (project ID and owner added to `app.json` by `eas init`). Added `eas.json` with a `development` profile (dev client, internal distribution, APK). EAS generated and stores the Android signing key. Started the first cloud build. Updated the build command in `AGENTS.md`.
- Verified: `npx expo-doctor` 20/20 checks passed. Build upload succeeded.
- Not done / known issues: the first cloud build had not finished at commit time. Not yet installed on a phone.
- Next: a debug screen that runs `readTags` on real files, then test it on a phone with the development build.
- Blocked on: nothing.

## 2026-11-19 · Local file tag reader

- Done: `src/models/audio-tags.ts` (`readTags` reads the first 256 KB of a file with `expo-file-system` and parses title, artist and album with `music-metadata`, returning no tags when parsing fails; `parseTags` parses bytes). `src/models/audio-tags.test.ts` (3 tests on a hand-built ID3v2.3 tag). Added `jest.config.js`, `babel.config.js`, `npm test` script. New dependencies: `expo-file-system`, `music-metadata`, dev `jest`, `jest-expo`, `@types/jest`, `@babel/plugin-transform-dynamic-import`. Updated test commands in `AGENTS.md`.
- Verified: `npm test` 3 passed. `npx tsc --noEmit` shows only the 3 known template-file errors.
- Not done / known issues: not yet run on a phone, so `music-metadata` under Metro and Hermes is still unproven. Tested only with an mp3 tag, not flac or m4a. `npx expo lint` not run (installs ESLint on first use). `npx expo install` fails with an `--allow-scripts` npm error, so packages were installed with `npm install` at SDK-matched versions. `npm audit` reports 3 moderate issues inside `expo` (via `minimatch`).
- Next: run `readTags` on a phone in a development build against real mp3, flac and m4a files.
- Blocked on: nothing.

## 2026-11-19 · Project setup and backend skeleton

- Done: filled `AGENTS.md` placeholders (project, stack, commands, generated paths, branch rule). Added `DECISIONS.md`, `OPEN-QUESTIONS.md`, this file. Scaffolded `backend/` (`pyproject.toml`, `.python-version` 3.12, `app/main.py` with `GET /health` and API docs disabled, `tests/test_health.py`, `.env.example`, `.gitignore`).
- Verified: `cd backend && uv run pytest` 2 passed. `uv run ruff check` and `uv run ruff format --check` clean.
- Not done / known issues: `npx tsc --noEmit` fails with 3 errors, all in Expo template files (`animated-icon.web.tsx`, `app-tabs.web.tsx`, `constants/theme.ts`) that the planned UI replaces. `npx expo lint` not run because it installs ESLint on first use. App test runner (`jest-expo`) not added yet.
- Next: add `jest-expo` and the first app component with its test: a device check that `music-metadata` parses tags under Metro and Hermes.
- Blocked on: nothing.
