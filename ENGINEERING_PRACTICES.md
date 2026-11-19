# Engineering Practices

> Generic rules for how code is designed, written, tested and reviewed, for any project, language or platform.
>
> **Core practices (sections 1–6)** follow the six practices in Christian Mbah, *"6 Best Practices in Software Engineering"* (DEV Community, May 2025): https://dev.to/chrismbah/6-best-practices-in-software-engineering-2io6 — summarised and turned into instructions, not copied.
> **Additional practices (section 7)** are general engineering defaults added on top of the article.
>
> **Project rules win.** If the project's own `CLAUDE.md`, `AGENTS.md`, contributing guide or established conventions say something different, follow the project.

---

## Why these matter

Best practices are the approaches that reliably produce better results. In software they mean higher-quality, maintainable code with fewer bugs and less rework, better security, smoother collaboration, and lower cost over the life of a project. Code built this way stays adaptable as technology and requirements change.

---

## 1. DRY: Don't Repeat Yourself

- Don't duplicate logic across the codebase. Put shared logic in one reusable place (a function, class, module or component) and use it wherever it's needed.
- Look for repeated patterns and abstract them into reusable building blocks.
- Payoff: a change happens in one place and applies everywhere, so there's less technical debt, fewer inconsistencies, and code that is easier to read, test and debug.
- Balance with KISS and YAGNI: abstract a pattern once it is genuinely repeated, not in anticipation of repetition that may never happen.

## 2. KISS: Keep It Simple

- Solve the problem in front of you with the most straightforward, readable solution.
- Avoid over-engineering: no extra layers of logic, abstraction or handling that aren't needed yet. "Future-proofing" usually just makes code harder to understand, test and maintain.
- Handle extra scale or edge cases when a real need appears, not pre-emptively. (Exception: security, input validation and error handling are always needed now; see `SECURITY.md` and section 7.)
- Simple code is easier to debug, easier for others to pick up, and easier to extend. Write what's necessary and nothing more.

## 3. YAGNI: You Aren't Gonna Need It

- Build only what is actually required now, from verified requirements, not what *might* be needed later.
- Don't add features, options or functionality "just in case". Speculative code bloats the codebase, wastes time, and creates more room for bugs and confusion.
- Ship lean working software early, then iterate on real user feedback rather than guesses.
- Lean code is easier to refactor or scale later, once the real need is clear.

## 4. Testing

- Testing is not optional. Code must do what it's meant to do under real-world conditions, not only the happy path.
- Tests are a safety net: they catch bugs early, prevent regressions, and make refactoring and new features safe.
- Use the right level for the job:
  - **Unit tests** for individual functions.
  - **Integration tests** for how parts of the system work together.
  - **End-to-end tests** that simulate real user interactions.
- Not every line needs a test. Prioritise code that is critical to functionality and code that is likely to change.
- Bug fixes come with a test that would have caught the bug.
- Run the relevant tests before declaring a task done, and report what ran and the result. Good tests let anyone change the code confidently.

## 5. Design before coding

- Think the solution through before writing code. Jumping straight in leads to rework and confusion.
- Design doesn't have to mean formal diagrams or long documents. It can be as light as sketching the flow, defining the data models, or breaking the problem into smaller parts.
- Be clear on *what* is being built and *how* the pieces fit together before implementing. This applies to features, APIs and system structure alike.
- **For Claude Code:** before any non-trivial change, write a short plan (files to touch, data shapes, steps, risks) and check it against the request. Ask if anything is unclear.

## 6. Code reviews

- Every change is reviewed. Reviews catch issues early and keep the codebase consistent with team standards.
- A good review goes beyond spotting bugs and nitpicking syntax. Understand the intent of the code, give constructive feedback, and suggest improvements that make it cleaner, more efficient or easier to understand.
- Treat reviews as shared learning: new patterns, better naming, smarter approaches.
- Reviews spread knowledge, so no single person becomes a point of failure for a feature, and they reduce technical debt.
- **For Claude Code:** before presenting a change, review your own diff the same way (intent, correctness, edge cases, consistency, tests). Give each change a short description of what changed, why, how it was tested, and any risk, and keep changes small enough to review properly.

---

## 7. Additional practices (not from the article)

**Readable, consistent code**
- Use the project's formatter and linter. Match existing patterns before introducing new ones.
- Names describe intent. Comments explain *why*, not what. Delete dead and commented-out code.
- Use the strictest type checking the project allows; comment any escape hatch.

**Version control**
- Small, focused commits that keep the build green. Imperative summary line, plus *why* if it isn't obvious.
- One logical change per branch or pull request. Never commit secrets, `.env` files or build output.
- Don't push, merge, release or deploy unless asked.

**CI and delivery**
- CI runs build, lint, type-check, tests and dependency scans on every push. Fix a red build before new work lands.
- Ship in small increments; keep rollback easy. Config comes from the environment, never hardcoded.

**Errors and observability**
- Never swallow errors silently. User-facing errors say what happened, whether work is safe, and what to do next.
- Structured logs with no sensitive data. Crash reporting in place before launch.

**Performance**
- Measure before optimising. Don't block the UI thread; paginate long lists; avoid N+1 queries.

**Documentation and dependencies**
- A README that gets someone from clone to running quickly. Record non-obvious decisions. Update docs in the same change.
- Add dependencies only when clearly worth it; ask first in an existing project. Use lockfiles. Check current docs rather than memory for library APIs.

**Working as an agent**
- Do what was asked and nothing that wasn't; mention other problems instead of fixing them uninvited.
- Read surrounding code, tests and docs before writing. When unclear or rules conflict, ask.
- Never make destructive or irreversible changes without confirmation. Report honestly what was and wasn't tested.

---

## Definition of done

- [ ] Designed before coding; does what was asked and nothing more (YAGNI)
- [ ] Simplest readable solution (KISS); no duplicated logic (DRY)
- [ ] Critical and change-prone code tested at the right level; tests pass
- [ ] Self-reviewed like a code review; change described clearly
- [ ] Lint and type-check pass; errors handled; nothing sensitive logged
- [ ] Docs updated where behaviour or setup changed
