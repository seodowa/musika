# Decisions

Newest first. Date, decision, reason, who made it.

## 2026-11-21

- **Closing Now playing (close button or Android back) slides it down (190 ms, ease-in, timing set by the user) before returning to the tab.** It slides over the page background, because the tab underneath isn't drawn while Now playing is open. A fade like the sort menu was considered and dropped. Made by: user.
- **Swiping the mini player sideways, either way, stops playback: past 120 dp, or a flick faster than 800 dp/s; anything less springs back. Screen readers get a "Stop playback" action on the mini player's song.** The gesture root (`GestureHandlerRootView`) wraps the tabs in `AppTabs`, around everything the user can touch. Made by: user (swipe, both directions), agent (thresholds, screen reader action, root placement).
- **Tapping the song that is already playing (in Your songs or Recently played) opens Now playing and leaves playback as it is, instead of starting it over.** Made by: user.
- **Stopping playback (swiping the mini player away, or swiping the paused notification away) stops the song, empties the queue, hides the mini player and removes the notification. Recently played is kept. The app then starts a fresh native playlist.** Reason: swiping the notification makes Android stop the media session, which leaves expo-audio's playlist unprepared, and expo-audio only prepares a playlist when it is created, so nothing would play again. The notification has no close button: expo-audio can't add one without native changes. Made by: user (behaviour, swipe only), agent (fresh playlist).
- **The lock screen and notification controls are turned on only after the first queue has finished loading.** Reason: the `Invalid PlayerInfo update` crash (`MediaUtils.mergePlayerInfo`, seen with `count=1, new index = 11` and `count=4, new index = 4`) looks like Media3's notification controller connecting to the new session while songs are still being added and keeping a short copy of the playlist. The user found rapid skipping no longer crashes after this. Made by: agent.
- **Next and Previous (Now playing and the mini player) are disabled while the queue is loading, and after a press until the player reports a different song.** Disabled means dimmed to the muted text colour and announced as disabled. A press the player can't act on (Next on the last song or Previous on the first with Repeat off, or a one-song queue) doesn't disable them, so they never stay stuck. Made by: user (both cases), agent (whole load rather than per neighbour, and the no-op exception).
- **The player controls (play/pause, next, previous) are not optimistic; they show what the native player reports.** Reason: the app sometimes crashed with an index out of bounds error while they were. Exception to the optimistic UI rule. Made by: user.
- **Only the chosen song is loaded into the native playlist inside the tap. The rest of the queue, and the reorder when shuffle is toggled, load in batches of 20 songs, one batch per frame (`requestAnimationFrame`), alternating the next and previous songs outward from the chosen one so both neighbours are there after the first frame. A newer pick or toggle stops the older load.** Reason: each native playlist call blocks JavaScript until Android's main thread runs it, so loading a whole library in the tap delayed the screen by about a second. Made by: user (frames), agent (batching).
- **After a seek, the seek bar's handle stays where it was dropped until the player reports a position near it, or, once the seek has finished, until the player's next position report. A failed seek puts the handle back and says so.** Replaces the same-day 1-second limit (no timer). Made by: agent, following the no-`setTimeout` rule.
- **Avoid `setTimeout` wherever possible; react to events (status updates, promises, layout) instead of waiting a fixed time.** Made by: user.
- **Optimistic UI is the default: a user action whose result the app already knows shows that result at once, and if it doesn't happen it is rolled back with a spoken message. Not for network results (search, downloads), folder scans, or destructive actions, which confirm first.** Made by: user (rule), agent (wording and exceptions).
- **Tapping a song in Your songs or a song tile in Recently played opens Now playing only when nothing is playing (no mini player). Otherwise it switches songs and stays on Library.** Made by: user.
- **After a seek, the seek bar's handle stays where it was dropped until the player reaches it, for at most 1 second.** Reason: it jumped back to the old position before the player reported the new one. Made by: agent.
- **Cover art is read from each file's tags during a scan and copied into the app's own `artwork` folder, one file per distinct image, named by a hash of its content. An album takes the first cover found among its songs.** Reason: the song files live in folders the app only reads, and songs on one album usually share the same image. Made by: agent.
- **Now playing opens when the mini player's song is tapped and slides up over the tabs, with the tab bar and mini player hidden. The close button and Android back return to the tab it was opened from (Library if that tab is unknown).** It is a route inside the tabs navigator, not a modal stack. Made by: user (slide over tabs), agent (return to the opening tab).
- **Now playing follows the design's "D · Hybrid · Now playing" artboard with these changes: the header says just "Now playing" (the player doesn't track where a queue came from); no heart or "More options" until those features exist; the bottom pill has only Lyrics and Queue (no "This phone").** Made by: user.
- **Queue in Now playing's pill opens the Queue tab, so there is one queue page. Lyrics come from the song file's own tags.** Made by: user.
- **Shuffle and repeat show their state with a dot under the icon as well as the colour, and repeat one adds a small 1, so state isn't shown by colour alone (WCAG 1.4.1).** Made by: agent.
- **The seek bar seeks once when the finger lifts, and screen readers move it 10 seconds per step.** Made by: agent.
- **Tapping a song tile in Recently played plays the whole library in the Library's current sort, starting at that song.** Shuffle and repeat apply as they do from the Songs list; songs sorted before it only play if Repeat all wraps around. Replaces playing the song on its own. Made by: user.
- **A new queue is loaded around the chosen song: it is added and played first, then the songs after it are appended and the songs before it are inserted at the front one by one. The app follows the native playlist's position only once its track count matches the queue.** Reason: the likely cause of the `Invalid PlayerInfo update` crash was jumping straight to a far index after many single-song changes. Made by: user (to fix it now), agent (approach).
- **There is a Queue tab, second after Library: tabs are Library, Queue, Search and Profile.** It opens a page for the song queue. Replaces the three-tab decision of 2026-11-19 and 2026-11-20; the bar keeps its 225 dp minimum width and grows to fit the fourth tab. Made by: user.
- **The tab list (name, route, label, order) lives in `src/constants/tabs.ts`, the one place the tab bar and the navigator read from.** Made by: user (one source), agent (location).
- **The template `.web` files are removed; web uses the same components as Android.** Made by: user.
- **Library opens on Songs sorted by Name.** Replaces the defaults of Playlists and Recently added. Made by: user.
- **The pill tab bar switches to the pressed tab at once; the navigation follows as a React transition.** Same idea as the optimistic Library filter chips. A tab press a screen blocks does not move the pill. Made by: user (optimistic), agent (transition).

## 2026-11-20

- **The mini player and the pill tab bar have a 1 px `#8197b3` outline (`Palette.outline`), and Library content scrolls under them.** Reason: so they read as floating over the list; the outline is 6.19:1 against the page and 4.64:1 against the card, above the 3:1 WCAG non-text minimum, where `#3e5c76` would only reach 2.65:1. The design draws neither. Made by: user (floating and outline), agent (colour).

- **Playback uses `expo-audio`'s native playlist (`useAudioPlaylist`).** Reason: it moves to the next track and handles lock-screen controls natively, which keeps working while Android pauses JavaScript in the background. Made by: agent, approved by user.
- **Tapping a song plays the Songs list in its current sort from that song. Repeat cycles off, all, one. Shuffle plays the chosen song first, then the rest in random order; toggling it while playing reorders the upcoming songs without restarting the current one.** Made by: user (behaviour), agent (details).
- **The app does not ask for notification permission, and `app.json` does not add `POST_NOTIFICATIONS`.** Reason: Android 13+ exempts media playback notifications from it, so the player's notification and controls already show (confirmed on the phone); least privilege. Made by: user, on the agent's recommendation.
- **(Replaced 2026-11-21: tapping opens Now playing.) The mini player does nothing when tapped until Now playing is built.** Made by: user.

- **Albums are one per title, whatever their artists, and an album's artists come from its songs.** `albums.artist_id` is dropped (migration 2 merges albums that shared a title). The Albums list shows the artist of the album's earliest-added song, then "and N others" for the rest. Reason: "Download" and similar albums were split into one row per artist. Made by: user (merge and subtitle), agent (artists from songs, approved by user).
- **Migrations run with foreign keys off and check them before committing.** Reason: rebuilding a table otherwise sets songs' album to null and deletes plays. Made by: agent.

- **Commits go back to asking the user first.** Several components may still be built in one run. Replaces the same-day permission to commit without asking. Made by: user.
- **Library shows a skeleton of placeholder rows whenever the chosen filter hasn't loaded, and filter switches show it at once.** A skeleton rather than a spinner, because it shows the shape of what's coming and nothing jumps when rows arrive. An in-memory cache of results per filter was tried and removed: switching felt much more instantaneous on the phone without it. Made by: user (skeleton, cache trial), agent (placeholder rows).
- **Local folders are added with the system folder picker; the app requests no storage permission.** The picker gives lasting read access to the chosen folder only. Reason: SECURITY.md (prefer system pickers over broad permissions). Made by: agent.
- **The Local folders screen is reached from a "Local folders" link on Profile and lists each folder with its song count and Scan and Remove buttons.** Removing asks first, because it also takes the folder's songs out of playlists and Recently played; the files stay on the phone. Made by: agent, for the user's review.
- **Scanning picks up mp3, m4a, aac, flac, ogg, opus and wav files, skips hidden files and folders, and goes at most 12 folders deep. Untagged files are named after the file.** Made by: agent.

- **Until further notice, several components may be built per run and each is committed on its own without asking, once tests, type-check and lint pass.** Overrides the AGENTS.md "one component per run" and "ask before committing" rules for now. Made by: user.
- **"Recently played" is a sideways-scrolling row with three square tiles visible, instead of the design's fixed 3-column grid.** Reason: it holds up to 10 items. Tiles show the item's kind (Song, Playlist, Album) under the title, as the design does. Made by: agent, for the user's review.
- **Library list rows have no "More options" button until there are actions for it.** Made by: agent, for the user's review.
- **The Library list's heading follows the filter ("Your playlists", "Your songs"…), and each filter has its own empty message saying where items come from.** Made by: agent, for the user's review.

- **The Library database schema (7 tables: artists, albums, scan_paths, songs, playlists, playlist_songs, plays) is approved as drawn in the "Musika Library Database" ERD, revision 3.** Tables are created by numbered migrations in `src/models/migrations.ts`; the version is kept in `PRAGMA user_version` and each migration runs in a transaction. Made by: user (schema), agent (migration mechanism).
- **A local song must come from a scan folder (`scan_path_id` required), and a YouTube song must have its video id and download quality.** Enforced with CHECK constraints. Made by: agent.
- **Database tests run on Node's built-in `node:sqlite` through the same `Db` interface the app uses with `expo-sqlite`.** Its types are declared locally in `jest/node-sqlite-types.d.ts` for the few methods used, instead of adding `@types/node`. Made by: agent.

- **All playlists are local, made in the app. The user's YouTube Music songs and playlists are only fetched online for browsing; a song is stored on the phone only once it is downloaded, and must be downloaded to play.** Nothing is sent back to YouTube Music. Replaces the same-day decision to import and sync YouTube Music playlists. Made by: user.
- **Downloading a whole YouTube Music playlist also creates a local playlist with the same name and song order.** Made by: user.
- **Every stored song has a file.** A downloaded song whose file disappears is deleted like a missing local file. Made by: agent, for the user's review.
- **Each song has one main artist; featured artists stay in the title.** Made by: user.
- **When a scanned local file disappears from the phone, its song is deleted and removed from every playlist.** Made by: user.
- **"Recently played" records a playlist or album once when playback starts from it, and a song when it is played on its own. It shows up to 10 items.** Made by: user.

- **The Library sort menu is a bottom sheet titled "Sort by" with one check-marked row per option, and the default sort is Recently added.** Reason: the design has the button but no menu; the default puts new downloads first. Made by: agent, for the user's review.

- **Library filters are Songs, Playlists, Albums and Artists, with Playlists selected by default. The Library does not separate scanned local files from YouTube Music downloads.** Made by: user.
- **The Library sort options are name, artist, recently played and recently added.** Made by: user.
- **"Recently played" mixes songs, playlists and albums.** There are no generated mixes. Made by: user.
- **Scanned local files appear under Songs, and also under Albums and Artists when their tags have an album or artist.** Made by: user.

- **The debug tag screen redirects to Library in release builds.** Reason: it is a dev tool and the route was still reachable by deep link. Made by: agent, from a code review the user asked to fix.

- **The navigation theme is always dark, built from the design palette, whatever the phone's light/dark setting.** Reason: the design is dark only, and the light theme's near-white background flashed between screens. Made by: agent, after the user reported the flash.

- **Library is the `index` route; Search and Profile are `search` and `profile`. The template Explore screen is deleted.** Made by: user.
- **The debug tag screen is reached through a dev-only "Tags (debug)" link on Profile, not a tab.** The pill bar keeps the design's three tabs. Made by: user.
- **Tabs use expo-router's JS `Tabs` with a custom `tabBar`, replacing `NativeTabs`.** The bar is hidden on routes that are not one of the three tabs. Reason: `NativeTabs` draws the platform's own bar and cannot show the design's pill. Made by: agent.

- **App linting uses ESLint 9 with `eslint-config-expo` (flat config in `eslint.config.js`), set up by `npx expo lint`.** Made by: user.
- **The pill tab bar is 225 dp wide instead of the design's 300 px.** Reason: it has three tabs instead of the design's four (there is no Home tab). Made by: user.
- **The active tab's cream pill slides between tabs with Reanimated (240 ms ease-out), the other tabs glide with a layout transition, and the icon colours and label fade over the same time.** Reanimated follows the system "reduce motion" setting. Made by: user (sliding pill), agent (timing).
- **Jest uses Reanimated's and Worklets' official mocks (`jest/setup.js`), with Reanimated's startup module mocked out.** Reason: Reanimated 4.7.1's startup calls `setCSSEventHandler`, which throws under Jest. The mock does not keep shared values between renders, so animation positions are checked on the phone, not in unit tests. Made by: agent.

- **Screens with no design (Profile, Playlist detail, the Queue and "This phone" tabs in Now playing) are designed by the agent from the existing six screens, for the user to review later.** Made by: user.
- **Muted text is `#8197b3` instead of the design's `#748cab`.** Reason: `#748cab` on the card color `#1d2d44` is 4.02:1, below the 4.5:1 WCAG AA minimum. `#8197b3` is the smallest lightening of the same hue that passes (4.64:1 on cards, 6.19:1 on the page background). Made by: agent.
- **Design tokens live in `src/constants/design.ts`, separate from the template's `src/constants/theme.ts`.** Reason: template screens still import `theme.ts`; it is removed together with them. Made by: agent.

## 2026-11-19

- **The app does not request microphone access.** `expo-audio` is configured with `microphonePermission: false` and `recordAudioAndroid: false`. Background playback is enabled. Reason: least privilege; the app only plays audio. Made by: agent.
- **App bundles transform the regex `v` flag with `@babel/plugin-transform-unicode-sets-regex`, and a local Babel plugin (`babel/reject-runtime-imports.js`) replaces variable `import()` calls inside `file-type` with a rejected promise.** Reason: `file-type`, a dependency of `music-metadata`, uses both, and Hermes cannot compile them. The variable `import()` is only in Node-only code the app never calls. Made by: user (regex plugin), agent (local plugin).
- **The app ID is `com.seodowa.musika` for both the Android package and the iOS bundle identifier.** Made by: user.
- **Development builds run on EAS cloud, Android only for now, as an installable APK.** Reason: this Linux machine has no Android SDK and cannot build iOS. An iOS build on a real device needs a paid Apple Developer account. Made by: user.
- **App tests run on Jest 30 with `jest-expo`, configured in `jest.config.js`.** Reason: `jest-expo` 58 is built on Jest 30. Made by: agent.
- **`@babel/plugin-transform-dynamic-import` is enabled in `babel.config.js` only when tests run.** Reason: `music-metadata` loads its format parsers with `import()`, which Jest cannot run without converting it to `require()`. App bundles are not affected. Made by: user.
- **In Jest, `music-metadata` resolves to `lib/core.js`.** Reason: it is the file Metro picks on a phone, and the package exports no `require` entry for Jest to find. Made by: agent.
- **Google sign-in uses OpenID Connect for identity, plus a separate one-time "Link YouTube Music" step using the OAuth device-code flow.** Reason: ytmusicapi only accepts tokens from a "TVs and Limited Input devices" Google client, so normal sign-in tokens do not reliably reach the YouTube Music library. Made by: user.
- **The backend is stateless with no server database.** Tokens live in the phone's secure storage and are sent per request. The server only holds the Google client secret and refreshes tokens. Reason: library and downloads live on the device, and nothing needs cross-device sync. Made by: user.
- **Audio only.** Search never returns videos, and downloads never fetch a video stream. Only the audio file, artwork and metadata are stored. Made by: user.
- **Downloads go through the backend, which runs yt-dlp and streams the file to the phone.** Reason: YouTube stream URLs are tied to the requesting IP, so handing them to the phone is unreliable. Made by: agent, approved by user.
- **Download quality options are Normal (about 128 kbps AAC) and High (about 160 kbps Opus).** Reason: YouTube serves nothing higher without Premium. 256 kbps AAC needs Premium plus browser cookies, which our OAuth tokens cannot provide. 320 kbps and lossless are not served, and re-encoding to a higher bitrate only grows the file. Made by: agent, approved by user.
- **MVC layout.** App: models are SQLite and files (`src/models`), controllers are hooks and services (`src/controllers`), views are routes and components (`src/app`, `src/components`). Backend: models are gateways to ytmusicapi and yt-dlp, controllers are FastAPI routers, views are Pydantic response schemas. Made by: user.
- **There is no Home tab.** Tabs are Library, Search and Profile, with Library first. Reason: the design shows a Home icon but only Library is drawn for it. Made by: user.
- **The backend is self-hosted on the user's own server, possibly a free VPS later.** It runs as a single instance behind a reverse proxy with TLS, so an in-memory rate limiter is enough. Made by: user.
- **Local file tags are read with `music-metadata`, parsing only the first ~256 KB of each file.** Reason: actively maintained pure-JS parser that works on Android and iOS. `@missingcore/audio-metadata` was rejected because it calls `expo-file-system` methods that throw on SDK 58. If `music-metadata` does not run under Metro and Hermes, fall back to a native Expo module using Android `MediaMetadataRetriever` and iOS `AVAsset`. Made by: user.
- **The Local folders screen reuses the Downloads screen's list style**, since it has no design. Made by: user.
- **Backend tests use `httpx2` instead of `httpx`.** Reason: Starlette deprecated `httpx` for its test client. Made by: agent.
