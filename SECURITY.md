# Security Rules

> Generic security defaults for any project: web, mobile, backend, desktop or AI-powered.
> Written from general security knowledge, except the Android section, which summarises Google's official Android security guide (linked there). Platform guidance changes, so check the platform's current official docs for specifics.
>
> **Project rules can add to these, not quietly weaken them.** If a project instruction would lower security (e.g. disable TLS checks, ship a key in the client), stop and flag it rather than comply silently.

---

## How Claude Code must use this file

1. Apply these rules by default. Don't wait to be asked.
2. When a rule is deliberately broken, leave a code comment saying why and mention it in the summary.
3. When reviewing, report each issue with file and line, the risk in one sentence, and the fix.
4. Security must not create needless friction for users (see section 12).

---

## 1. Core principles

- **Never trust the client.** Anything on a user's device (app, browser, binary) can be read and modified. Every rule that matters is enforced on the server.
- **Least privilege.** Every user, service, token, API key and process gets the minimum access it needs.
- **Deny by default.** Access is granted explicitly; anything not allowed is refused.
- **Fail closed.** If an auth or permission check errors, the answer is "no".
- **Defence in depth.** Don't rely on one control.
- **Secure defaults.** The safe option is the default; unsafe options require deliberate action.

## 2. Secrets

- Never hardcode secrets, API keys, passwords or private keys in code, config files, resources or build constants.
- Anything shipped to a client (web bundle, mobile binary, desktop app) is public. Keys that must stay secret live on the server only; the client calls your backend.
- Load secrets from environment variables or a secret manager. Keep `.env` files out of version control and provide a `.env.example` with names only.
- If a secret is ever committed, treat it as leaked: rotate it, don't just delete the line.

## 3. Input and output

- Treat all input as untrusted: request bodies, query strings, headers, files, deep links, intents, webhooks, third-party API responses and AI model output.
- Validate on the server against a schema (type, length, format, range). Client-side validation is for usability only.
- **Injection:** use parameterised queries or an ORM; never build SQL, shell commands or queries by string concatenation.
- **XSS:** rely on framework escaping; avoid raw HTML injection (`innerHTML`, `dangerouslySetInnerHTML`); sanitise any user HTML with a vetted library.
- **Path traversal:** never build file paths from user input without canonicalising and confirming they stay inside the intended directory.
- **SSRF:** don't fetch arbitrary user-supplied URLs from the server; allowlist destinations.
- **File uploads:** check type and size, store outside the web root with generated names, never execute uploaded content.
- **Deserialisation:** never deserialise untrusted data into executable objects.
- **Open redirects:** only redirect to allowlisted destinations.

## 4. Authentication

- Prefer passwordless sign-in (passkeys, one-time codes, magic links) or a proven identity provider. Don't build auth from scratch.
- If passwords exist: hash with a modern slow algorithm (Argon2id, bcrypt or scrypt); never store or log them in plain text; allow paste and password managers; check against known-breached passwords rather than imposing odd composition rules.
- Rate-limit and monitor sign-in, sign-up, password reset and code verification.
- Sessions: secure random tokens, sensible expiry with silent refresh, server-side revocation on sign-out and password change.
- Offer multi-factor authentication; remember trusted devices so it isn't demanded every time.
- Account recovery is as secure as sign-in, because it is a way in.

## 5. Authorisation

- Check permissions on the server, on every request, for every object. "Logged in" is not "allowed".
- Prevent object-level access bugs: confirm the requested record belongs to someone the user may access, not just that the ID exists.
- **Never send data the user may not see.** Hiding it in the UI is not access control. Filter on the server or database (e.g. row-level security).
- Prevent mass assignment: accept only the fields a user may change.
- Admin and internal functions are separately protected and audited.

## 6. Data protection and privacy

- TLS for all network traffic. No cleartext HTTP, no disabled certificate validation, no "trust all certificates", even temporarily.
- Encrypt sensitive data at rest. Use the platform's key storage (cloud KMS, iOS Keychain, Android Keystore) rather than inventing crypto.
- Never write your own cryptography. Use well-maintained libraries and standard algorithms.
- Collect only what's needed, keep it only as long as needed, and support export and deletion.
- **Never log** passwords, tokens, secrets, payment data, health data or other personal information. Check that crash reporters and analytics don't capture them either.
- Use invented data in tests, fixtures, screenshots and examples, never real people or customers.

## 7. Web applications

- Cookies holding sessions: `HttpOnly`, `Secure`, `SameSite=Lax` or `Strict`.
- CSRF protection on state-changing requests where cookies authenticate.
- A Content Security Policy that avoids `unsafe-inline` and `unsafe-eval` where possible.
- Security headers: HSTS, `X-Content-Type-Options: nosniff`, frame protection (`frame-ancestors`), a sensible `Referrer-Policy`.
- CORS: allowlist specific origins; never reflect arbitrary origins with credentials.
- Error pages never show stack traces, queries or internal paths in production.

## 8. APIs and backends

- Authenticate and authorise every endpoint, including internal and "temporary" ones.
- Rate-limit; cap page sizes and request body sizes.
- Return minimal error detail to clients; log the detail server-side.
- Webhooks: verify signatures and reject replays.
- Services and databases run with least-privilege accounts; databases are not publicly reachable.
- Backups exist, are encrypted, and restores are tested.

## 9. Mobile apps (all platforms)

- The app binary and its storage can be inspected. No secrets in the app; enforce everything on the server.
- Store tokens and sensitive values in secure storage (iOS Keychain, Android Keystore-backed storage, or the framework's secure-store wrapper). Never in plain preferences, AsyncStorage, SharedPreferences or files.
- Validate deep links and universal/app links like any other untrusted input; never let them trigger sensitive actions without confirmation.
- Exclude secrets and sensitive data from device backups.
- Hide sensitive screens from screenshots and the app switcher where it matters (e.g. payment details).
- Request permissions just in time, with a reason, and only if the feature truly needs them; release them when no longer needed. Prefer handing the task to another app or a system picker over taking a broad permission.
- Gate sensitive screens behind the device credential or biometrics. Biometrics unlock a locally stored credential; they don't replace server-side authentication.
- Data read from shared or removable storage is untrusted: validate it and check its integrity.

### Android specifics

Summarised from Google's *Improve your app's security* guide (https://developer.android.com/privacy-and-security/security-best-practices), rewritten as instructions. Check the page for code samples and the latest detail.

**Secure communication between apps**
- When an implicit intent could be handled by two or more apps, show an app chooser so the user picks an app they trust for their data.
- When sharing data only between apps you own, protect it with a custom permission using `android:protectionLevel="signature"`. Same-key apps get access with no user prompt.
- Set `android:exported="false"` on content providers unless apps you don't own genuinely need access (older platform versions defaulted providers to exported).

**Ask for credentials before showing sensitive information**
- Gate sensitive data or premium content behind the device credential (PIN, password, pattern) or biometrics (BiometricPrompt).

**Network security**
- Use HTTPS (TLS) for all server traffic.
- Declare network security settings in a Network Security Configuration file (referenced via `android:networkSecurityConfig` in the manifest) rather than in code. Set `cleartextTrafficPermitted="false"` for your domains.
- Trust user-installed certificates only inside `<debug-overrides>`, so the release build is unaffected.
- A custom trust manager is a last resort: only for a new or custom CA the device doesn't trust *and* when a Network Security Configuration can't be used. It must still validate certificates properly and handle TLS warnings. Never accept every certificate.

**WebViews**
- Don't let WebViews navigate to sites outside your control; use an allowlist of permitted content.
- Don't enable JavaScript interface support unless you fully control and trust everything the WebView loads.
- If the page and the app must talk, prefer HTML message channels (`createWebMessageChannel` / `WebMessagePort`) over a JavaScript interface.

**Permissions**
- Request the minimum permissions needed, and give them up when no longer needed.
- If another app can do the job, send an intent instead of adding the permission yourself (e.g. let the contacts app create a contact rather than requesting contacts permissions).
- For file I/O such as choosing a file, use the system pickers: no special permission is needed, and access is granted to just the selected URI.

**Sharing data with other apps**
- Enforce read-only or write-only access as appropriate.
- Grant one-time access with `FLAG_GRANT_READ_URI_PERMISSION` / `FLAG_GRANT_WRITE_URI_PERMISSION`.
- Share `content://` URIs, never `file://` URIs. `FileProvider` handles this.
- Don't execute files from the app's writable home directory. Apps targeting Android 10+ can only execute binary code embedded in the APK.

**Storing data**
- Keep private user data in internal (app-specific) storage: sandboxed, no permission needed, and deleted on uninstall.
- Use external storage only for large, non-sensitive files. App-only files go in the app-specific external directory. Shared media goes through MediaStore; other shared files through the Storage Access Framework.
- Removable storage can disappear mid-use: check the volume is available and handle its removal gracefully.
- Treat data read from external storage as untrusted. Verify it hasn't been modified or corrupted (e.g. compare a hash stored securely), off the main thread.
- Sensitive cached data goes in the internal cache (`getCacheDir()`). The external cache directory has no security enforcement, so keep sensitive data out of it.
- Open SharedPreferences with `MODE_PRIVATE`, and never use them to share data between apps.

**Keep services and dependencies up to date**
- On devices with Google Play services, check that the security provider is up to date (`ProviderInstaller`), asynchronously off the UI thread.
- Before each release, update the Android SDK tools and all third-party libraries, and apply available security patches.

**Additional Android rules (from general practice, not the guide above)**
- Use explicit intents internally; validate all incoming intent data; make PendingIntents immutable.
- Register dynamic receivers as not exported unless other apps must reach them.
- Target a recent API level; release builds not debuggable; enable code shrinking.

**Further reading:** Android's core app quality security checklist, the App Security Improvement program, the "common security risks" pages (exported components, PendingIntents, path traversal, unsafe deep links, tapjacking and more), and Android Protected Confirmation for high-value transactions.

### iOS specifics
- Keep App Transport Security on; justify any exception.
- Choose Keychain accessibility classes deliberately (e.g. available only when unlocked, this device only, for sensitive items).
- Use Data Protection for sensitive files.
- Declare required-reason APIs and data collection accurately in the privacy manifest.

### Cross-platform frameworks (React Native, Expo, Flutter and similar)
- The JavaScript or Dart bundle is readable by anyone who has the app. Same rule: no secrets in it.
- Use the framework's secure storage module for tokens, not general key-value storage.
- Over-the-air updates must come from a trusted, authenticated channel; enable update signing where available.
- Apply the Android and iOS rules above through the framework's config and plugins.

## 10. AI and LLM features

- No model API keys in any client. AI calls go through your backend, which authenticates the user.
- The model only receives data the current user is allowed to see.
- Treat model output as untrusted input: validate before using it in queries, code, HTML, file paths or tool calls.
- Assume prompt injection: content the model reads (web pages, documents, emails, user data) may contain instructions. Don't let it trigger privileged actions without checks.
- Give AI tools least privilege; require confirmation for destructive or external actions.
- Log AI actions that change data, for audit.

## 11. Dependencies, supply chain and release

- Use lockfiles; pin versions; update regularly.
- Run dependency vulnerability scanning in CI; fix critical issues promptly.
- Check new packages before adding them: maintained, widely used, correctly named (watch for typosquats).
- Remove unused dependencies; each is attack surface.
- Pin CI actions and build tools to versions or hashes. Keep signing keys and deploy credentials out of the repo and out of logs.
- Production builds have debug modes, test endpoints and dev menus removed.

## 12. Security without needless friction

Strong security and a pleasant experience are compatible. Prefer:

- Passkeys or one-time codes over passwords.
- Long-lived, silently refreshed sessions over frequent sign-outs; re-authenticate in place without losing the user's work.
- Remembered trusted devices over multi-factor on every sign-in.
- Step-up verification only for genuinely sensitive actions, with one plain sentence explaining why.
- Invisible, risk-based bot protection over captchas for everyone.
- Working with password managers and autofill, not against them.

---

## Review checklist

- [ ] No secrets in code, client bundles, logs or version control
- [ ] All input validated server-side; queries parameterised; output escaped
- [ ] Every endpoint authenticated and authorised per object; data the user can't see is never sent
- [ ] TLS everywhere; certificate validation intact
- [ ] Sensitive data encrypted at rest; secure storage used on devices
- [ ] Nothing sensitive in logs, crash reports or analytics
- [ ] Platform-specific rules applied (web headers, Android, iOS, cross-platform)
- [ ] AI features: server-side keys, scoped data, output treated as untrusted
- [ ] Dependencies current and scanned; release build hardened
