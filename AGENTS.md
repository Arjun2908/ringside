# Ringside: notes for agents

- Personal analytics companion for Oura Ring data. Next.js App Router, TypeScript, Postgres via Drizzle (embedded PGlite when `DATABASE_URL` is unset). See README.md for the map of `src/`.
- Oura's API agreement bars feeding API data to any AI model. Do not add LLM features over stored data, and do not ask the user to paste their Oura data into a chat. Develop against the sample data (`Explore with sample data`) or the fake source in `tests/sync.test.ts`.
- Partner data must pass through `loadSharedRows` (src/lib/view.ts) so unshared metrics are stripped server-side. Never read another user's rows directly in a page.
- Props from server pages to client charts must be serializable: pass data and `Fmt` descriptors, never functions.
- Schema changes: append idempotent SQL to `MIGRATIONS` in `src/lib/db/ddl.ts` and mirror it in `schema.ts`.
- Chart colors come from CSS variables in `globals.css`, validated for light and dark. Do not invent new series colors.
- Before finishing: `npm run typecheck && npm run lint && npm test && npm run build`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
