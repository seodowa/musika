# Open questions

Things waiting on a human. Don't build on an unanswered question.

- **Fix the four play queue races found by the TLA+ model?** They are listed under "Known findings" in `.claude/skills/verify-play-queue/SKILL.md`. Each one needs a tap within a few milliseconds to one frame of a track change, a fill or a new play. Two of them can leave the app showing or saving the wrong current song. One can leave the native playlist with a song twice and another missing. Asked 2026-11-28.
