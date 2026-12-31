# Social Assassin

A mobile-first web app for playing Assassin with friends. See [`docs/PRD.md`](docs/PRD.md) for the product requirements and [`docs/TECHNICAL_DESIGN.md`](docs/TECHNICAL_DESIGN.md) for the architecture. [`docs/HANDBOOK.md`](docs/HANDBOOK.md) is the quick reference for running games and the deployment.

## Development

Requires Node.js 24+ and Docker.

```bash
npm install
cp .env.example .env.local   # then set SUPER_ADMIN_CODE
docker compose up -d         # local Postgres
npm run db:migrate
npm run dev
```

## Database

```bash
npm run db:generate   # create a migration after editing src/server/db/schema.ts
npm run db:migrate    # apply migrations to DATABASE_URL (defaults to the Docker database)
```

## Checks

```bash
npm test                    # all tests (integration tests need Docker Postgres running)
npm run test:unit           # engine tests only, no database needed
npm run test:integration    # service tests against Postgres
npm run typecheck
npm run lint
```

Integration tests connect to `TEST_DATABASE_URL` (defaults to the Docker database) and create a throwaway database per test file.

### End-to-end tests

```bash
npx playwright install chromium   # once
npm run test:e2e                  # builds the app, starts it on port 3200, plays a game on simulated phones
```

They need the Docker database with migrations applied. CI runs them on every push.

To smoke-test a deployment instead, point them at it. The game test leaves a finished "E2E …" game behind; delete it from `/super-admin`.

```bash
PLAYWRIGHT_BASE_URL=https://your-site.vercel.app SUPER_ADMIN_CODE=... npm run test:e2e
```

## Deploying (Vercel + Neon)

1. **Push the repo to GitHub** and import it in Vercel (framework preset: Next.js).
2. **Add Neon** from the Vercel Marketplace (Storage → Neon). It sets `DATABASE_URL` (pooled, used by the app) and `DATABASE_URL_UNPOOLED` (direct, used by migrations). Turn on **preview branches** so every preview deployment gets its own copy of the database.
3. **Set `SUPER_ADMIN_CODE`** in Vercel → Settings → Environment Variables, for Production only (`openssl rand -base64 32`). Use a different value for Preview if you want super admin there.
4. **Match regions:** `vercel.json` pins functions to Portland (`pdx1`), next to the Neon database in `aws-us-west-2`. Every request queries the database, so keep the two in the same region if either moves.
5. **Deploy.** Vercel runs `npm run vercel-build`, which applies pending migrations and then builds.

Things to know:

- Migrations run before the build. If the build then fails, the previous deployment keeps serving with the new schema, so keep migrations backward compatible (add columns and tables; drop things in a later release).
- Without Neon preview branches, preview deployments migrate and write to the production database.
- Changing `SUPER_ADMIN_CODE` signs out every super admin browser. It needs a redeploy to take effect.
- The session cookie is `Secure` in production, so the site must be served over HTTPS (Vercel does this).

## Layout

- `src/game/engine.ts`: pure game logic (assignments, eliminations, chain invariants). No database access.
- `src/server/db/`: Drizzle schema and client. Database constraints back up the engine's invariants.
- `src/server/services/`: every write, each in one transaction that locks the game row first.
- `src/server/queries/`: reads. Players read only their own assignment, in `queries/me.ts`. Admins read every assignment during play in `queries/admin.ts`, but never in a game where they hold a seat.
- `src/server/auth.ts` and `src/server/session.ts`: browser sessions, permissions and super admin sign-in.
