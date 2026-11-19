# Decisions

Newest first. Date, decision, reason, who made it.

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
