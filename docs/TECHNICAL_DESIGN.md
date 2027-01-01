# Technical Design: Social Assassin

Companion to `docs/PRD.md`. This document defines the toolset, architecture, data model, game engine, and build order for the MVP.

---

# 1. Goals

1. **Correct game engine:** the target chain can never become inconsistent, even with concurrent or repeated submissions.
2. **Server-enforced privacy:** a player's target and contract can only ever be read by that player's browser.
3. **Low maintenance:** one language, one repository, one deployment, managed database, no servers to patch.
4. **Refresh-based UI:** every page is rendered on the server from the current database state. No client-side state to get out of sync.

---

# 2. Toolset

## 2.1 Recommended stack

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript | One language for UI, server and tests. |
| Web framework | Next.js (App Router) | Server-rendered pages and form actions in one project. Pages can work without client-side data fetching. |
| Database | PostgreSQL (Neon, managed) | Row locks and transactions make atomic eliminations simple. Managed backups and point-in-time restore. Free tier is enough for friend groups. |
| Database access | Drizzle ORM + `pg` driver | Typed schema in TypeScript, plain SQL-like queries, generated SQL migrations. |
| Styling | Tailwind CSS | Mobile-first utilities, no separate design system to maintain. |
| Tests | Vitest + fast-check | Fast unit tests and property-based tests for the engine. |
| Local database | Docker Compose (Postgres 16) | Same database engine locally, in CI and in production. |
| Hosting | Vercel | Deploys from GitHub on every push. Preview URLs for pull requests. HTTPS included. |
| CI | GitHub Actions | Runs type-check, lint and tests against a Postgres service container. |

The app has exactly two runtime services: the Next.js app on Vercel and the Postgres database on Neon.

## 2.2 Alternatives considered

- **Single server + SQLite (for example on Fly.io):** simplest database code, because SQLite serializes all writes. Rejected because you then own a disk volume, backups, and restore. Neon gives managed backups for free.
- **Ruby on Rails 8 + SQLite:** equally maintainable if you already know Ruby. Same volume and backup trade-off as above.
- **SvelteKit or React Router instead of Next.js:** smaller frameworks, but Next.js has the largest ecosystem and the most hosting and documentation support. The architecture below works the same with either.
- **Firebase or Supabase with client-side access:** rejected. Secret assignments and the elimination transaction must live on the server; row-level security rules for a chain rewrite are harder to get right than one server function.

---

# 3. Architecture

```
Phone browser
   │  HTML pages (server-rendered) and form posts (Server Actions)
   ▼
Next.js app on Vercel
   ├── app/            Routes and pages. Thin: read via queries, write via services.
   ├── server/auth     Cookie session → Viewer { browserId, isSuperAdmin }.
   ├── server/services Mutations. Own transactions, locking and authorization.
   ├── server/queries  Reads. Public queries never select assignment columns.
   └── game/engine     Pure functions. No database, no I/O, no randomness source of its own.
   ▼
PostgreSQL on Neon
```

**Layer rules:**
1. `game/engine` is pure TypeScript and is tested without a database.
2. Only `server/services` writes to the database. Every write runs inside one transaction.
3. Only `server/queries/me.ts` and `server/queries/admin.ts` may read `target_player_id` and `contract_id`: `me.ts` only for the viewer's own player row, `admin.ts` only for an admin with no seat in the game.
4. Pages never import the database client directly.

**Request style:** every mutation is a Server Action that ends in a redirect (Post/Redirect/Get). Refreshing a page never resubmits a form. All routes are dynamic and uncached.

---

# 4. Data model

All IDs are random UUIDs. All timestamps are `timestamptz`.

## 4.1 Tables

### `browsers`
One row per browser that has created, joined or administered a game.

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| token_hash | text, unique | SHA-256 of the session cookie value. The raw token is never stored. |
| super_admin_code_hash | text, nullable | SHA-256 of the super admin code at sign-in time. See 5.3. |
| created_at | timestamptz | |

### `games`

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | Used in public URLs. |
| name | text | 1–60 characters. Default "Assassin Game". |
| status | enum `setup`, `active`, `completed`, `cancelled` | |
| invite_code | text, unique | 128-bit random, base64url. Only shown on the admin dashboard. |
| admin_claim_token_hash | text, nullable | Set when the super admin generates an admin link. Cleared when used. |
| winner_player_id | uuid, nullable | FK → players. Set only when `completed`. |
| created_at, started_at, ended_at | timestamptz | `ended_at` is set on completion or cancellation and used for archive sorting. |
| deleted_at | timestamptz, nullable | Soft delete by the super admin. |

### `game_admins`

| Column | Type | Notes |
|---|---|---|
| game_id | uuid FK | |
| browser_id | uuid FK | |
| created_at | timestamptz | |

Primary key `(game_id, browser_id)`. A game can have more than one admin browser, for example after the super admin issues a new admin link.

### `players`

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| game_id | uuid FK | |
| browser_id | uuid FK | The browser that owns this seat. |
| display_name | text | 1–30 characters, trimmed. |
| display_name_key | text | `lower(trim(display_name))`, for uniqueness. |
| status | enum `active`, `eliminated` | |
| target_player_id | uuid, nullable | Current target. Null before start, after elimination, for the winner, and after cancellation. |
| contract_id | uuid, nullable | Current contract. Null in the same cases. |
| contract_replaced_by_boss | bool, default false | True while the player holds a contract an admin wrote for them during play. Cleared when they inherit a contract, are eliminated, or the game is cancelled. Drives the "Updated by the Boss" label. |
| elimination_count | int, default 0 | Brag stat. |
| finish_rank | int, nullable | 1 = winner. Set when eliminated or when winning. |
| joined_at, eliminated_at | timestamptz | |

### `contracts`

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| game_id | uuid FK | |
| description | text | 1–280 characters, trimmed. Duplicate text allowed. At most 500 per game. |
| created_at | timestamptz | |

### `eliminations`

| Column | Type | Notes |
|---|---|---|
| id | uuid PK | |
| game_id | uuid FK | |
| sequence | int | 1 to N−1, in commit order. |
| assassin_player_id | uuid FK, nullable | Null when the Boss eliminated the player. |
| eliminated_player_id | uuid FK | |
| contract_id | uuid FK, nullable | The contract the assassin completed. Null exactly when `assassin_player_id` is. |
| eliminated_at | timestamptz | |

## 4.2 Constraints

The database enforces the invariants that matter, so a bug in application code fails loudly instead of corrupting a game.

- `players`: unique `(game_id, browser_id)`. One seat per browser per game.
- `players`: unique `(game_id, display_name_key)`.
- `players`: partial unique index on `target_player_id` where not null. Nobody is targeted twice.
- `players`: partial unique index on `contract_id` where not null. No contract is held twice.
- `players`: check `target_player_id <> id`. Nobody targets themselves.
- `players`: composite foreign keys `(game_id, target_player_id) → players(game_id, id)` and `(game_id, contract_id) → contracts(game_id, id)`. Assignments can never cross games.
- `eliminations`: unique `eliminated_player_id`. A player is eliminated at most once. This also makes eliminations idempotent.
- `eliminations`: unique `(game_id, sequence)`.
- `eliminations`: composite foreign keys keep the assassin, victim and contract in the same game, and a check prevents self-elimination.
- `eliminations`: check that the assassin and contract are both set (a player's hit) or both null (an admin elimination).
- `players`: checks that eliminated players hold no assignment, and that a target and contract are always set or cleared together.
- `games`: check that only completed games have a winner.

---

# 5. Identity and authorization

## 5.1 Browser session

- Cookie `sid`: 32 random bytes from `crypto.randomBytes`, base64url.
- Flags: `HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`, max age 400 days (the browser maximum).
- The server stores only `sha256(token)` in `browsers.token_hash`.
- The cookie is created lazily, the first time a browser creates a game, joins a game, claims an admin link, or signs in as super admin.
- `server/session.ts` is the only code that touches Next.js cookies: `getViewer()` for pages and Server Actions, `ensureViewer()` for Server Actions that need an identity. Everything else, including tests, works with `server/auth.ts`, which takes the token and super admin code as arguments.
- The cookie is always set by the server in an HTTP response, never by client JavaScript.

## 5.2 Viewer and permissions

`getViewer()` reads the cookie and returns `{ browserId, isSuperAdmin }` or an anonymous viewer.

| Check | Rule |
|---|---|
| `canAdmin(game)` | `isSuperAdmin` or a `game_admins` row exists for this browser and game. |
| `myPlayer(game)` | The `players` row with this game and this browser, if any. |
| `canSeeGame(game)` | `deleted_at is null`, or `isSuperAdmin`. |

Every service function receives the viewer and checks permissions inside its transaction.

## 5.3 Super admin

- Deployment setting `SUPER_ADMIN_CODE`: at least 32 random characters, for example from `openssl rand -base64 32`.
- Sign-in on `/super-admin`: compare `sha256(input)` and `sha256(SUPER_ADMIN_CODE)` with `crypto.timingSafeEqual`. On success, store `sha256(SUPER_ADMIN_CODE)` in `browsers.super_admin_code_hash`.
- On each request, `isSuperAdmin` is true only if the stored hash equals the hash of the current setting. Changing `SUPER_ADMIN_CODE` revokes every super admin browser at once.
- Signing out clears `super_admin_code_hash` for that browser only.
- Because the code is long and random, guessing is infeasible without rate limiting.

## 5.4 Admin claim link

- The super admin generates a link for a game in setup or active state. The server creates 32 random bytes, stores the hash in `games.admin_claim_token_hash`, and shows `/g/{id}/claim-admin?token=...` once.
- Opening the link shows a **Become admin** button. Only the button's form post performs the claim, because messaging apps prefetch links.
- Claiming adds the browser to `game_admins` and clears the token hash, so the link works once. Generating a new link replaces the old one.

## 5.5 Cross-site request forgery

Next.js Server Actions reject requests whose `Origin` header does not match the host. Together with `SameSite=Lax`, this covers the MVP.

---

# 6. Game engine (`game/engine.ts`)

Pure functions over plain data. Randomness is passed in so tests can be deterministic.

```ts
type Rng = (maxExclusive: number) => number; // production: crypto.randomInt

type ChainPlayer = {
  id: string;
  status: "active" | "eliminated";
  targetId: string | null;
  contractId: string | null;
};

function createAssignments(
  playerIds: string[],
  contractIds: string[],
  rng: Rng,
): Map<string, { targetId: string; contractId: string }>;

function eliminate(
  players: ChainPlayer[],
  assassinId: string,
  expected: { targetId: string; contractId: string },
): EliminateResult;

function checkInvariants(players: ChainPlayer[]): void; // throws on violation
```

## 6.1 `createAssignments`

1. Reject if fewer than 3 players, more than 100 players, or fewer contracts than players.
2. Shuffle the player IDs with Fisher–Yates using `rng`. Player `p[i]` targets `p[(i + 1) % n]`. This is one cycle that includes everyone, and it does not depend on join order, IDs or names.
3. Shuffle the contract IDs separately and give `c[i]` to `p[i]`. Unused contracts stay unassigned.

## 6.2 `eliminate`

Validation, in order:
1. The assassin exists and is active. Otherwise `not_active`.
2. The assassin's current target and contract equal `expected`. Otherwise `stale`.

Effects, with `victim = assassin.target`:
- The completed contract is the assassin's current contract.
- If `victim.targetId === assassinId`, this is the final elimination. The assassin gets no target and no contract.
- Otherwise the assassin inherits `victim.targetId` and `victim.contractId`.
- The victim becomes eliminated, with no target and no contract.
- `finishRank` for the victim is the number of active players before this elimination. The winner gets rank 1.

Returns `{ victimId, completedContractId, newTargetId, newContractId, victimFinishRank, isFinal }`.

## 6.3 `checkInvariants`

- Active players with a target form exactly one cycle that contains every active player, unless exactly one active player remains, who has no target.
- Every active player in the cycle has exactly one contract, and no contract appears twice.
- Eliminated players have no target and no contract.
- No player targets themselves or an eliminated player.

The service calls `checkInvariants` inside every start and elimination transaction, before commit. With at most 100 players this costs microseconds. A violation rolls the transaction back.

---

# 7. Services and concurrency

## 7.1 Locking rule

Every mutating transaction for a game begins with:

```sql
SELECT * FROM games WHERE id = $1 FOR UPDATE;
```

This serializes all writes within one game: joins, contract edits, start, eliminations and cancellation. Different games never block each other. Default `READ COMMITTED` isolation is enough because all reads after the lock see the latest committed state.

## 7.2 Operations

| Service | Allowed when | Who | Effect |
|---|---|---|---|
| `createGame(name)` | always | anyone | Insert game in `setup` with a random invite code. Add the browser to `game_admins`. |
| `joinGame(inviteCode, name)` | `setup`, fewer than 100 players | anyone with the code except the game's own admins (the super admin may join) | If this browser already has a seat, return it. Otherwise refuse the game's admins (`admin_cannot_play`), validate the name and insert the player. |
| `leaveGame` / `removePlayer` | `setup` | the player / admin | Delete the player row. |
| `addContracts(lines)`, `editContract`, `deleteContract` | `setup` | admin | Trim each line, drop empty lines, insert, update or delete. |
| `replaceAssignedContract(playerId, expectedContractId, text)` | `active` | admin without a seat in the game | If the player is eliminated or no longer holds `expectedContractId`, return `assignment_changed`. Same text is a no-op. Otherwise insert the text as a new contract, point the player at it and set `contract_replaced_by_boss`. Check invariants. |
| `startGame` | `setup` | admin | Check counts. Run `createAssignments` with `crypto.randomInt`. Write assignments. Set status `active` and `started_at`. Check invariants. |
| `assassinate(expectedTargetId, expectedContractId)` | `active` | the assassin's own browser | See 7.3. |
| `eliminateByAdmin(playerId, expectedInheritorId, expectedTargetId, newContract)` | `active` | admin without a seat in the game | Run `adminEliminate` on the locked chain. If the player is out, or their hunter or target isn't what the admin saw, return `assignment_changed`. Otherwise eliminate the player, give their hunter the player's target and `newContract` as a new row with `contract_replaced_by_boss`, and record an elimination with no assassin or contract. The last two: the hunter wins, no contract needed. Check invariants. |
| `cancelGame` | `setup` or `active` | admin | Set status `cancelled` and `ended_at`. Clear all targets and contracts, so unfinished assignments can never be revealed. |
| `createAdminClaimLink` | `setup` or `active` | super admin | See 5.4. |
| `claimAdmin(token)` | `setup` or `active` | anyone with the token except a player in the game | See 5.4. A player in the game gets `admin_cannot_play` and the link stays valid. |
| `deleteGame` | any status | super admin | Set `deleted_at`. If the game is in setup or active, cancel it in the same transaction. |

Domain errors such as `stale`, `not_admin`, `name_taken` and `not_enough_contracts` are returned as typed results and shown as friendly messages. They are not thrown as exceptions.

## 7.3 Assassination transaction

```
BEGIN
  lock game row (7.1)
  me = player for (game, viewer.browserId)              -- none → not_a_player

  -- Idempotent retry: the same confirmation already succeeded.
  if an elimination exists with assassin = me and eliminated = expectedTargetId
       and contract = expectedContractId:
     COMMIT; return the original result

  if game.status != 'active'         → game_not_active
  load all players in the game
  result = engine.eliminate(players, me.id, expected)  -- stale / not_active / ok

  1. update victim: status eliminated, target null, contract null,
                    contract_replaced_by_boss false, eliminated_at now, finish_rank
  2. update me:     target and contract = inherited values (null if final),
                    contract_replaced_by_boss false,
                    elimination_count + 1, finish_rank 1 if final
  3. insert elimination (sequence = previous count + 1, completed contract)
  4. if final: game status completed, ended_at now, winner = me
  checkInvariants(reloaded players)
COMMIT
redirect to the player dashboard
```

The victim is updated before the assassin because of the unique indexes. The victim must release their target and contract before the assassin takes them.

**Why `expected` is enough for staleness:** a player's target only ever moves forward along the chain, and contracts are never reused, so the same `(target, contract)` pair can never come back. An admin's replacement is a new contract row for the same reason. The confirmation form posts the pair the player saw, as hidden fields.

---

# 8. Reads and privacy

| Module | Used by | May read assignments? |
|---|---|---|
| `queries/public.ts` | homepage, public game page, results | No. Selects explicit columns only, never `target_player_id` or `contract_id`. |
| `queries/me.ts` | player dashboard, confirmation page | Only the viewer's own player row, located by `browser_id`. Includes `contract_replaced_by_boss` as the "Updated by the Boss" label. |
| `queries/admin.ts` | admin and super admin dashboards | Every active player's assignment, only while the game is `active` and only for an admin with no seat in the game. Adds the invite code and the contract pool during setup. |

Additional rules:
- A game's own admins never hold a seat in it. The super admin may join any game, so any admin (or super admin) with a seat in a game, including seats that predate this rule, can't see or replace that game's assignments.
- The elimination history, including contracts, is returned only for `completed` and `cancelled` games.
- An eliminated player sees who eliminated them and their own past eliminations, including the contracts they completed. A player the Boss eliminated sees only "The Boss", never who inherited their target.
- Deleted games return "not found" to everyone except the super admin.
- A test asserts that the objects returned by public queries, and by admin queries apart from `assignments`, never contain `targetId` or `contractId` keys.

---

# 9. Routes

| Route | Screen |
|---|---|
| `/` | Homepage: active games and past games. Links to the viewer's own dashboards where they have a seat or admin access. |
| `/games/new` | Create game. On success, redirect to the admin dashboard. |
| `/join/[inviteCode]` | Join form. Redirects to the dashboard if this browser already has a seat. |
| `/g/[gameId]` | Public game page: roster and status, or results when completed or cancelled. |
| `/g/[gameId]/play` | Player dashboard: waiting for start, active assignment, eliminated, or game over. |
| `/g/[gameId]/play/confirm` | Assassination confirmation: "Have you successfully completed your contract against [Target]?" |
| `/g/[gameId]/admin` | Admin dashboard: setup or active. Includes the invite link and contract management in setup, and every assignment with contract replacement during play. |
| `/g/[gameId]/claim-admin` | Claim admin from a super admin link. |
| `/super-admin` | Sign-in form, or the super admin dashboard when signed in. |

The confirm button is disabled while the form submits, to reduce double taps. Idempotency handles the rest.

---

# 9a. Visual theme

- **Fonts:** headlines and buttons use Anton (`font-display`, always uppercase), a free condensed font in the spirit of GTA's HUD type, self-hosted by `next/font`. The classic GTA font, Pricedown, needs a paid license for web embedding, so it isn't used. HUD labels (`font-hud`) and body text use the system sans-serif.
- **No image assets.** The sunset glow, neon mission card, WASTED / MISSION PASSED text, wanted-level stars and sticky note are plain CSS and emoji in `src/app/ui/card.tsx` and `src/app/globals.css`. Colors are Tailwind theme tokens in `globals.css`: `night` (page), `card`, `line`, `ink`/`soft`/`muted` (text), `accent` (neon pink), `sunset`, `violet`, `alive`, `wasted`, `gold`, `sticky`. Dark mode only.
- **Shared class names** live in `src/app/ui/styles.ts`, a plain module, so server and client components can both import them.

---

# 10. Testing

The engine and services are complete and tested before any UI work, as required by the PRD.

## 10.1 Engine unit and property tests (no database)

- Deterministic examples from the PRD, including Alice → Bob → Charlie → David, the corrected leaderboard example, and the final-two case.
- Property tests with fast-check, for any player count from 3 to 100 and any sequence of eliminations:
  - `checkInvariants` holds after every step.
  - The game ends after exactly N − 1 eliminations.
  - The winner has no target and no contract.
  - Finish ranks form exactly the set 1..N.
  - The sum of elimination counts is N − 1.
- `createAssignments`: rejects fewer than 3 players, more than 100 players and too few contracts; never reuses a contract; always forms one cycle. Over many runs with a seeded RNG, each player is equally likely to target each other player, so join order does not predict targets.
- `eliminate`: stale target, stale contract, eliminated assassin.

## 10.2 Service integration tests (real Postgres)

Run against the Docker Compose database. A global setup migrates a template database once; each test file gets its own copy, so files run in parallel without sharing state.

- Full game from create to completion through the service layer.
- Retry: the same `assassinate` call twice returns the same result and records one elimination.
- Stale: an assassination with an outdated `expected` pair is rejected and changes nothing.
- Concurrency: with Alice → Bob → Charlie, run Alice's and Bob's submissions in parallel many times. Each run ends in one of the two outcomes the PRD allows, and invariants hold.
- Authorization: non-admins cannot start, cancel, edit or replace contracts; the super admin can; a rotated super admin code revokes access; a claim token works once; a game's own admins cannot join it, the super admin can, and players cannot claim admin.
- Privacy: public query results contain no assignment fields; admin results contain them only in `assignments`, only during play and never for an admin with a seat; elimination history is hidden while the game is active.
- Lifecycle: no joins after start, no pool edits after start, contract replacement only during play with stale-edit and stale-confirmation protection, no assassinations after completion or cancellation.

## 10.3 UI tests

- Playwright tests in `e2e/` at a phone viewport, against a production build (`npm run test:e2e`, also in CI):
  - Happy path: create game, join three players in separate browser contexts, start, replace a contract as the admin, eliminate twice, see results.
  - Super admin: sign in, generate an admin link, claim it once, delete the game.
- Manual check on iOS Safari and Android Chrome before the first real game.

---

# 11. Project structure

```
assassin-game/
├── docs/
│   ├── PRD.md
│   └── TECHNICAL_DESIGN.md
├── src/
│   ├── app/                    Next.js routes (section 9)
│   ├── game/
│   │   ├── engine.ts
│   │   └── engine.test.ts
│   └── server/
│       ├── db/schema.ts        Drizzle schema (section 4)
│       ├── db/client.ts
│       ├── auth.ts             Tokens, viewer, permissions (section 5)
│       ├── session.ts          Next.js cookie glue (section 5.1)
│       ├── services/           Mutations (section 7)
│       └── queries/            public.ts, me.ts, admin.ts (section 8)
├── drizzle/                    Generated SQL migrations
├── tests/                      Service integration tests (lifecycle, assassinate, auth, privacy)
├── docker-compose.yml          Local Postgres
└── .github/workflows/ci.yml
```

---

# 12. Configuration and deployment

| Setting | Where | Purpose |
|---|---|---|
| `DATABASE_URL` | Vercel (from the Neon integration), `.env.local` locally | Postgres connection string. Use Neon's pooled connection string in production. |
| `DATABASE_URL_UNPOOLED` | Vercel (from the Neon integration) | Direct connection used by migrations. Falls back to `DATABASE_URL`. |
| `SUPER_ADMIN_CODE` | Vercel environment variables only | Super admin sign-in code. Never committed. |

- **Migrations:** generated by `drizzle-kit generate` and committed. Applied by the `vercel-build` script (`drizzle-kit migrate && next build`), which Vercel runs instead of `build`. Keep migrations backward compatible, because the previous deployment keeps serving if the build fails after migrating.
- **Connections:** `pg` pool registered with `attachDatabasePool` from `@vercel/functions`, which closes idle connections before Vercel suspends a function.
- **Preview deployments:** the Neon–Vercel integration can create a database branch per preview deployment, so pull requests never touch production data.
- **Backups:** Neon point-in-time restore.

---

# 13. Build order

1. **Scaffold:** Next.js + TypeScript + Tailwind, Drizzle, Docker Compose Postgres, Vitest, CI.
2. **Engine:** `createAssignments`, `eliminate`, `checkInvariants`, with unit and property tests.
3. **Schema and services:** tables and constraints, auth, all services, integration tests including concurrency, authorization and privacy.
4. **Setup screens:** create game, join, admin setup dashboard with contract management.
5. **Gameplay screens:** player dashboard, confirmation, eliminated view.
6. **Public screens:** homepage, public game page, results.
7. **Super admin:** sign-in, dashboard, admin claim links, delete.
8. **Deploy and play-test:** Vercel + Neon, test on real phones, run a small test game.

---

# 14. Risks and notes

- **In-app browsers and home-screen apps:** links opened inside Instagram, WhatsApp or other in-app browsers, and sites added to the iOS home screen, use their own cookie storage. A player who joins in one and later opens Safari will not find their seat. Mitigation for the MVP: the join page tells players to open the link in their main browser and keep using it. A per-player resume link would solve this fully but is out of scope.
- **Super admin code leak:** gives admin access to every game, but never to assignments. Rotate by changing `SUPER_ADMIN_CODE`; all super admin browsers are signed out.
- **Database cold starts:** Neon's free tier suspends idle databases, so the first request after a quiet period can take a second or two longer. This is acceptable for refresh-based play.
