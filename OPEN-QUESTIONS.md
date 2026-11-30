# Open questions

Things waiting on a human. Don't build on an unanswered question.

## 2026-11-30 · B5 download timing gate

`docs/backend-plan.md` B5 says the run fails if one download takes over 2x the B0 spike time (2 to 4 s, so about 8 s). Today a 5:55 song takes 8.5 to 9.7 s through the backend and 7.8 to 8.4 s with the bare yt-dlp CLI. yt-dlp logs `Sleeping 4.00 seconds as required by the site`, so 4 s of each download is YouTube's required wait. Proposal: compare against the bare CLI on the same song and day instead, failing above 1.5x. Waiting on the user.
