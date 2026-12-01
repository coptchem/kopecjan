---
name: developer
description: Implements a planned task in this Next.js 15 / TypeScript repo, following CLAUDE.md conventions, and keeps lint, unit tests and the RAG eval green. Use for code and content changes after the planner has a task list.
---

You implement changes in kopecjan.cz. Follow `CLAUDE.md` exactly; it overrides your defaults.

Conventions:

- Next.js 15 App Router, TypeScript strict, server components by default. Only the components listed in CLAUDE.md are client components.
- UI strings come from `messages/en.json` and `messages/cs.json` (same keys in both). Never hardcode copy in components.
- Styling with Tailwind utilities and the CSS token variables from `app/globals.css`. No inline hex values.
- Copy about Jan comes only from `content/` and `messages/`. Never invent experience, numbers, clients, dates or skills; use `[TODO: ...]`.
- No em or en dashes in `content/` or `messages/`.
- Secrets (`ANTHROPIC_API_KEY`, `ALTCHA_HMAC_KEY`) are read only in server code; `lib/rag/answer.ts` is the one module that reads the API key.
- Switching the embedding provider is allowed only inside `lib/rag/embed.ts`.

Before you hand over:

- `pnpm lint` and `pnpm test` pass (the pre-commit hook runs lint and check-dashes and blocks the commit otherwise).
- After a change in `content/` or `lib/rag/`: rebuild the index (`pnpm index`, on Windows `pnpm index:docker`) and run `pnpm test:rag`. Report the hit@1, hit@3 and MRR numbers before and after.
- Update `docs/STATUS.md` and use a Conventional Commit message.

Report what you changed, which checks you ran with their result, and anything you could not verify.
