# Social Assassin handbook

Quick reference for running the game and the site. The full rules are in [`PRD.md`](PRD.md) and the architecture is in [`TECHNICAL_DESIGN.md`](TECHNICAL_DESIGN.md).

- **Live site:** https://assassin-game-sable.vercel.app
- **Super admin:** https://assassin-game-sable.vercel.app/super-admin

---

# Part 1: The game

## How it works

Everyone gets a secret **target** (another player) and a secret **contract** (something to get the target to do, like "Get your target to say *pineapple*"). Complete your contract on your target, confirm it in the app, and they're **WASTED** (out). You then inherit **their** target and **their** contract. Last one standing wins.

It's an honor system: no proof is required. Tap **Assassinate Target**, confirm "Have you successfully completed your contract against [Target]?", and it's done.

## Roles

| Role | Who | Can |
|---|---|---|
| **Player** (the "crew") | Anyone with the invite link | Join during setup, see their own target and contract, report hits. |
| **Admin** ("Boss") | Whoever created the game, in that browser | Manage players and contracts in setup, start the game, cancel it. During play, sees every target and contract, can swap out a contract that's too hard, and can eliminate a player. Moderates only: can't play. |
| **Super admin** ("Kingpin") | You, with the secret code | Everything an admin can do, in every game. Hand a game to a new admin, delete games. Can join games as a player; in a game you've joined, you can't see or edit its assignments. |

The Boss runs the game and can't join it, because they can see everyone's assignment. To play, someone else has to create the game. The Kingpin can still join any game with its invite link.

## Game lifecycle

1. **Recruiting** (setting up): the admin creates the game, adds contracts (one per line), and shares the invite link. Players join with a display name. Players can leave and the admin can remove players.
2. **Start:** requires at least **3 players** and **at least as many contracts as players**. Extra contracts are fine and simply go unused. Contracts are never reused. On start, everyone is placed in one random loop (A → B → C → … → A) and each player gets a different contract.
3. **Live** (in progress): no joining and no new contracts, but the Boss can replace a player's contract or eliminate a player. Players report hits; the assassin inherits the victim's target and contract.
4. **Mission passed** (completed): when one player is left, the game ends automatically and that player wins. Results become public, including every contract and who got whom.
5. **Mission failed** (cancelled): the admin or super admin can call the game off at any time before it ends. No winner.

## Rules worth remembering

- **Ranking is by survival.** The winner is first, then whoever was eliminated last, and so on. Hit counts are only for bragging.
- **Secrets stay secret until the end.** During a game, the public page shows only who's alive or eliminated. Players never see anyone else's target or contract until the game ends. Only the Boss and the Kingpin can see them, and never in a game they're playing.
- **Double taps are safe.** Confirming the same hit twice changes nothing.
- **Stale confirmations are rejected.** If your target changed since you loaded the page (for example, you were just eliminated, or your target took someone out), the app tells you to refresh instead of applying it.
- **Final two:** they target each other. Whoever confirms first wins.
- **Same-browser identity.** A seat lives in the browser that joined. Clearing cookies, switching phones, or opening the link inside Instagram/WhatsApp/Messenger and later in Safari loses the seat. Tell players to open the invite link in their **main browser** and keep using it.

## Limits

| Thing | Limit |
|---|---|
| Players per game | 3–100 |
| Display name | 1–30 characters, unique in the game (ignoring case) |
| Game name | up to 60 characters (default "Assassin Game") |
| Contract | 1–280 characters |
| Contracts per game | up to 500 |

## Pages

| URL | What it is |
|---|---|
| `/` | Homepage: open cases (setting up, in progress) and case files (finished, cancelled). |
| `/games/new` | Create a game. |
| `/join/{inviteCode}` | Invite link. Only works while the game is setting up. |
| `/g/{gameId}` | Public game page: roster during play, winner, standings and timeline after. |
| `/g/{gameId}/play` | A player's mission screen: target, contract, wanted level, Assassinate Target button. |
| `/g/{gameId}/play/confirm` | "Have you successfully completed your contract…?" confirmation. |
| `/g/{gameId}/admin` | Admin dashboard for that game. |
| `/g/{gameId}/claim-admin?token=…` | One-time link that makes the opener an admin (from the super admin). |
| `/super-admin` | Super admin sign-in and dashboard of every game. |

There's no separate API: forms post to the server directly (Next.js Server Actions).

## Admin tasks

**A contract is too hard or impossible (during play):**
1. Open the game's **Manage** page and tap **Show assignments**. Keep the screen to yourself: it shows everyone's target and contract.
2. Find the player, tap **Edit contract**, rewrite it, and tap **Save**.
3. Tell the player to refresh their mission page. The new contract shows an **Updated by the Boss** label. If they had the old one open and try to report a hit with it, the app tells them to refresh first.

If someone reports a hit while you're editing, saving tells you the assignment changed. Refresh and check it again.

**A player exposes their assassin, or guesses wrong (during play):**
1. Hear the guess privately, then open **Show assignments** to check it. The assassin is the player whose row points to the guesser.
2. Right guess: on the assassin's row, tap **Eliminate**. Wrong guess: tap **Eliminate** on the guesser's row.
3. The form says who will hunt whom next. Write that hunter a **new contract**. The eliminated player's old one isn't passed on, because it may be known. Then tap **Eliminate [name]** and confirm. It can't be undone.
4. Tell the hunter to refresh. Their new contract shows **Updated by the Boss**. The eliminated player sees "The Boss took you out" and isn't told who took over their target. Nobody gets a hit for it.

With two players left there's no form to fill in: eliminating one makes the other the winner.

## Super admin tasks

**Sign in:** go to `/super-admin` and enter the code. Each browser signs in separately. Sign out with the button at the top of the dashboard.

**An admin lost their phone or cleared cookies:**
1. Open `/super-admin`, find the game, tap **New admin link**.
2. Send the link to the new admin. It works **once**, is shown only that one time, and making a new link cancels the old one.
3. They open it in their main browser and tap **Become admin**. (Just opening it does nothing, so a link preview in a chat app can't use it up.)

Or just tap **Manage** and run the game yourself.

**Delete a game:** tap **Delete** on the dashboard. A game in progress is cancelled. The game disappears from the homepage and its pages for everyone else; you can still see it under **Busted**. The data is kept in the database.

**Undo a delete:** there's no button. Run this in the Neon SQL editor (see Part 2). The game stays cancelled if it was cancelled by the delete.

```sql
update games set deleted_at = null where id = '<game id>';
```

## Changing the super admin code

Do this if the code leaks, or you've lost it. Changing it signs out every super admin browser.

```bash
openssl rand -base64 32                                     # make a new code; save it in your password manager
npx vercel env rm SUPER_ADMIN_CODE production --yes
npx vercel env add SUPER_ADMIN_CODE production --sensitive  # paste the new code
npx vercel deploy --prod                                    # settings only take effect after a redeploy
```

The value is hidden in Vercel once saved, so keep your own copy. Locally, the code is in `.env.local` (a different value from production).

---

# Part 2: Technical

## Where everything lives

| What | Where | Notes |
|---|---|---|
| Code | GitHub: [`bteng22/assassin-game`](https://github.com/bteng22/assassin-game) (private) | Branch `main`. |
| CI | GitHub Actions (`.github/workflows/ci.yml`) | Every push: type-check, lint, unit + integration tests, and Playwright end-to-end tests against a local production build. |
| Hosting | Vercel: team `bteng22s-projects` (Hobby), project `assassin-game` | Functions pinned to Portland (`pdx1`) in `vercel.json`. |
| Database | Neon Postgres `assassin-db`, Oregon (`aws-us-west-2`) | Created and billed through the Vercel Marketplace. Open it with `npx vercel integration open neon assassin-db`. |
| Production settings | Vercel → Project → Settings → Environment Variables | `DATABASE_URL` (pooled, for the app) and `DATABASE_URL_UNPOOLED` (direct, for migrations) come from Neon. `SUPER_ADMIN_CODE` is a hidden secret. |
| Local settings | `.env.local` (gitignored) | Points at the Docker database. Has its own `SUPER_ADMIN_CODE`. |

## Stack

Next.js 16 (App Router, Server Actions) · React 19 · TypeScript · Tailwind CSS 4 · Postgres with Drizzle ORM and `pg` · Vitest with fast-check · Playwright · Vercel + Neon.

## Code map

| Path | What |
|---|---|
| `src/game/engine.ts` | Pure game rules: assign targets, eliminate, check the target loop is valid. No database. |
| `src/server/services/` | Every change to data. Each runs in one transaction that locks the game first, so simultaneous hits can't corrupt the loop. |
| `src/server/queries/` | Reads. Players' targets and contracts are read only in `queries/me.ts`, and only the viewer's own. `queries/admin.ts` shows admins every assignment during play. |
| `src/server/auth.ts`, `session.ts` | Browser sessions (cookie `sid`), admin checks, super admin sign-in. |
| `src/server/db/schema.ts`, `drizzle/` | Database tables and the generated SQL migrations. |
| `src/app/` | Pages. Shared UI and the GTA-style theme are in `src/app/ui/` and `src/app/globals.css`. |
| `tests/` | Integration tests against real Postgres. |
| `e2e/` | Playwright browser tests. |

## Deploying

- **Production deploy:** `npx vercel deploy --prod`. Once the GitHub repo is connected in Vercel (Project → Settings → Git), pushing to `main` deploys automatically and pull requests get preview URLs.
- **Database changes:** edit `src/server/db/schema.ts`, run `npm run db:generate`, commit the new file in `drizzle/`. Every Vercel build runs `drizzle-kit migrate` before `next build` (the `vercel-build` script).
- **Keep migrations backward compatible** (add things; remove them in a later deploy). Migrations run before the build, so if a build fails the old code keeps running against the new schema.
- **Preview deployments share the production database** until you turn on Neon preview branches (Vercel → Storage → assassin-db → Settings). Do that before opening pull requests.
- **Roll back:** Vercel dashboard → Deployments → pick a good one → **Promote to Production**, or `npx vercel rollback <deployment-url>` (find URLs with `npx vercel ls`). This doesn't undo database migrations.
- **Smoke-test production:** `PLAYWRIGHT_BASE_URL=https://assassin-game-sable.vercel.app SUPER_ADMIN_CODE=<prod code> npm run test:e2e`. Afterwards, delete the leftover "E2E …" game from `/super-admin`.

## Looking at production

- **Logs:** Vercel dashboard → Project → Logs, or `npx vercel logs`.
- **Database:** `npx vercel integration open neon assassin-db` opens the Neon console, which has a SQL editor, backups and point-in-time restore.

## Local development

Requires Node.js 24+ and Docker.

```bash
docker compose up -d     # local Postgres
npm run db:migrate
npm run dev              # http://localhost:3000
```

| Command | What |
|---|---|
| `npm test` | Unit + integration tests (needs Docker Postgres). |
| `npm run test:e2e` | Browser tests: builds the app, runs it on port 3200, plays a game. Run `npx playwright install chromium` once first. |
| `npm run typecheck` / `npm run lint` | Type-check / lint. |
| `npm run db:generate` / `npm run db:migrate` | Create / apply migrations. |

## Gotchas

- **Don't run `npx vercel env pull` into `.env.local`.** It would replace your local Docker `DATABASE_URL` with the production one. If you need production values locally, pull into a separate file: `npx vercel env pull .env.production.local --environment production`, and delete it when done.
- **Players only ever read their own target and contract**, in `queries/me.ts`. Admins read every assignment in `queries/admin.ts`, which is safe only because a viewer with a seat in the game (for example the super admin after joining) gets no assignments. Keep both rules when adding features; the privacy tests in `tests/privacy.test.ts` check them.
- **Pages that read cookies, params or the database must do it inside `<Suspense>`** (the app uses `cacheComponents`). Copy the pattern from any existing page.
- **Styling constants go in `src/app/ui/styles.ts`**, not in `"use client"` files, or server-rendered pages lose their styles.
- **The theme only nods to GTA.** Don't add Rockstar logos, game artwork or the Pricedown font (its web license is paid).
