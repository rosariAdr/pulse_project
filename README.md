# Pulse

A teacher-owned pre/post-class diagnostic for higher education. Proof of concept, V0.

The project's source of truth is the Notion **Pulse — Second Brain**. `CLAUDE.md` is its distilled mirror for Claude Code.

## Stack

React + Vite + TypeScript + Tailwind, hosted on Vercel. Supabase (EU region) for data and auth.

## Run it locally

```bash
npm install
cp .env.example .env.local   # then fill in the Supabase URL and anon key
npm run dev
```

## Working together

- `main` is production (Vercel, prod Supabase) and only ever receives `dev`, through a release pull request.
- `dev` is the integration branch (Vercel preview, dev Supabase). Every change goes on a short branch cut from `dev` (`feat/…`, `fix/…`, `chore/…`, `docs/…`) and comes back through a pull request. The `app`, `e2e` and `database` checks must be green to merge.
- Before a pull request: `npm run porte` (lint, types, unit, secret scan, build, Playwright). SQL changes also need a migration, a pgTAP test and `npm run db:reset && npm run db:test`.
- Conventions: `AGENTS.md`. Product context and decisions: `CLAUDE.md`. Tests: `docs/testing.md`. Provisioning a class: `docs/provisioning.md`. Pilot: `docs/pilot/`.
- After a work session, update the task's status on the Notion Scrum Board.
