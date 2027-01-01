# Product Requirements Document: Social Assassin

**Product type:** Mobile-first web application  
**Working name:** Assassin  
**Primary goal:** A simple multiplayer social elimination game where friends receive secret targets and administrator-defined contracts, eliminate targets through everyday interactions, and automatically inherit their next target and contract.

## 1. Product vision

Build a lightweight, mobile-friendly web application for groups of friends playing Assassin.

The game works as follows:

1. An administrator creates a game and invites friends using a shareable link.
2. The administrator adds a pool of custom contracts.
3. Players join the game.
4. The administrator starts the game.
5. Each player receives one secret target and one secret contract.
6. Players complete their contracts and assassinate their assigned targets.
7. When a player submits an assassination, the elimination happens immediately.
8. The assassin inherits the eliminated player's target and contract.
9. This continues until only one player remains.
10. The last surviving player wins.

The application should focus on three things:

- Secret target assignments.
- Custom contract management.
- Automatic elimination and target inheritance.

Everything else should remain simple.

---

# 2. Core principles

The following principles should guide all implementation decisions.

1. **Keep it simple:** Avoid features that don't directly support gameplay.
2. **Honor system:** Players are trusted to report legitimate assassinations. No target confirmation or evidence is required.
3. **Immediate eliminations:** Submitting an assassination immediately updates the game.
4. **Privacy:** Players can only see their own active target and contract. Other players and the public never see active targets or contracts. Administrators moderate rather than play, so they can see every active assignment in order to replace unworkable contracts. The super administrator can too, except in a game they have joined as a player.
5. **Automatic inheritance:** The assassin inherits the eliminated player's target and contract.
6. **Public games:** Game names, rosters, statuses and results are public to anyone who visits the site. Only invite links and active assignments are private.
7. **Historical games:** Completed and cancelled games are saved and accessible from the homepage.
8. **Mobile-first:** The application should work comfortably in mobile browsers.
9. **Reliable game engine:** All game logic must be implemented and thoroughly tested before building the UI.
10. **Irreversible actions:** Confirmed assassinations cannot be undone.

---

# 3. User roles

There are three roles: game administrator, player and super administrator.

## 3.1 Administrator

The administrator creates, moderates and manages games.

An administrator cannot participate as a player in a game they administer, because they can see every assignment once it starts.

**Administrator permissions:**
- Create a game.
- Name the game.
- Add, edit, and delete contracts before the game starts.
- View the player roster.
- Share the game invitation link.
- Remove players before the game starts.
- Start the game.
- View the current game status.
- View every active player's target and contract while the game is active.
- Replace an active player's contract while the game is active, for example when it is too hard or impossible.
- Eliminate an active player while the game is active, for example a player who was exposed or who guessed their assassin wrong (see 4.2.1).
- Cancel a game during setup or while it is active. "End Game" means "Cancel with no winner."

The administrator does not need:
- Dispute resolution.
- Elimination approval.
- Manual target reassignment beyond what an administrator elimination does.

Administrator sessions created before this rule may already hold a player seat in a game. Such an administrator cannot view or replace that game's assignments.

## 3.2 Player

Players can:
- Join a game through an invitation link.
- Enter a display name.
- View their own target.
- View their own contract.
- Submit an assassination.
- View their current game status.
- View completed games and their final results.

Players cannot:
- View other players' active targets.
- View other players' active contracts.
- Change their assignments.
- Modify game settings.
- Join a game after it has started.

No traditional user account or password should be required for the MVP. Use a secure browser session.

**Same-browser access (MVP):** A player's or administrator's identity lives in the browser that joined or created the game. If they clear cookies or switch devices, they cannot recover their seat. A lost game-administrator session can be restored by the super administrator (see 3.3). Cross-device recovery for players is out of scope.

## 3.3 Super administrator

The super administrator is a single site-wide role held by the site owner. It exists so that every game can still be managed if its administrator loses their session.

**Sign-in:**
- The site owner sets a long secret code as a server deployment setting.
- Entering the code on the `/super-admin` page signs in that browser as super administrator.
- If the super administrator loses their session, they enter the code again.
- The super administrator can sign out, for example after using a borrowed phone.

**Super administrator permissions:**
- Everything a game administrator can do, in every game.
- Generate a new administrator link for any game that is in setup or active. Opening the link makes that browser an administrator of the game. Generating a new link invalidates any previous unused link.
- Delete any game. Deleting hides the game from the homepage and public pages but keeps its data in the database.

**Restrictions:**
- The super administrator cannot reassign targets or modify completed games. Like an administrator, they can eliminate players in active games.
- A browser signed in as super administrator can join games as a player. In a game it has joined, it cannot view or replace that game's assignments.

**Acceptance criteria:**
- Super administrator permissions are enforced server-side.
- An incorrect code grants no access.
- The super administrator can manage a game whose administrator has lost their session.
- Deleted games no longer appear on the homepage or public game pages.
- Deleted game data is retained.

---

# 4. Game lifecycle

Each game has four states:

1. Setup
2. Active
3. Completed
4. Cancelled

## 4.1 Setup state

The administrator creates a game and configures it before starting.

The administrator can:
- Enter a game name.
- Add contracts.
- Share the invitation link.
- View the player roster.
- Remove players.
- Start the game.

Players can join but cannot see their assignments.

**Acceptance criteria:**
- The administrator can create a game without participating.
- Each game receives a unique ID.
- Each game receives a shareable invitation URL.
- Players can join through the invitation URL.
- Players must provide a display name.
- Display names must be unique within the same game.
- Players can leave before the game starts.
- The administrator can edit the contract pool before starting.
- The game requires at least 3 players.
- The game allows at most 100 players.
- The game requires at least as many contracts as players. Extra contracts are allowed.
- The administrator must explicitly start the game.
- Starting the game locks the player roster and contract pool.

## 4.2 Active state

When the administrator starts the game:

1. The server randomly generates target assignments.
2. The server randomly assigns contracts.
3. Every player receives one secret target and one secret contract.
4. Players can begin playing.

**Acceptance criteria:**
- Every active player receives exactly one target.
- Every active player receives exactly one contract.
- No player can target themselves.
- Every player is included in one continuous elimination loop.
- Target assignments are randomized.
- Contract assignments are randomized.
- Players can only view their own assignments.
- Administrators can view every active assignment and replace an active player's contract.
- The player roster and target loop are locked. The contract pool is locked except for administrator replacements.
- Players cannot join once the game has started.

### 4.2.1 Administrator eliminations

Players may challenge each other in person, with the administrator as referee. A player who correctly names their assassin gets that assassin eliminated; a player who guesses wrong is eliminated themselves. The administrator applies either outcome by eliminating the player.

When the administrator eliminates a player:
1. The player hunting them takes over their target, closing the loop as a normal elimination would.
2. That hunter does not inherit the eliminated player's contract. The administrator must write a new one, because the eliminated player, or the player who exposed them, may already know the old one.
3. Nobody is credited with a hit.
4. If only two players were active, the other one wins and no new contract is needed.

**Acceptance criteria:**
- Only administrators without a seat in the game, and the super administrator, can eliminate players, and only while the game is active.
- The elimination is refused, changing nothing, if the player was eliminated or their hunter or target changed since the administrator loaded the page.
- The new contract follows the usual 1–280 character rule, and the hunter sees it with the "Updated by the Boss" label.
- An eliminated player sees "The Boss took you out" and is never told who inherited their target.
- The history lists "The Boss wasted [player]" with no contract.
- Administrator eliminations cannot be undone.

## 4.3 Completed state

The game automatically completes when only one active player remains.

That player is declared the winner.

**Acceptance criteria:**
- The last remaining player is automatically declared the winner.
- The winner is left with no target and no contract.
- The game status changes to Completed.
- The final leaderboard is generated.
- The complete elimination history is preserved.
- Anyone can view the final results.
- No additional assassinations can be submitted.

## 4.4 Cancelled state

The administrator or super administrator can cancel a game during setup or while it is active. "End Game" is the same action as "Cancel": the game ends with no winner.

This is the MVP answer to stalled games, such as a player who stops playing or a contract that turns out to be impossible.

**Acceptance criteria:**
- Only the game administrator or super administrator can cancel a game.
- Completed games cannot be cancelled.
- Cancelled games have no winner and no final leaderboard.
- Cancelled games are saved in historical games.
- Cancelled games show the roster and any eliminations that happened before cancellation.
- Cancelled games never reveal the targets or contracts that were still active when the game was cancelled.
- Cancelled games cannot accept additional assassinations.
- Cancelled games are clearly labeled as cancelled.

---

# 5. Player registration and invitations

Keep the joining process as simple as possible.

## 5.1 Joining a game

The administrator receives a shareable invitation URL.

Players open the link and enter:
- Display name.

No password, email address, phone number, or account creation is required.

**Acceptance criteria:**
- Players can join using a direct invitation link.
- Each player receives a unique identity within the game.
- Display names must be unique within the game, ignoring case and surrounding whitespace.
- A browser can hold at most one player seat per game. Opening the invite link again in the same browser returns to the existing seat.
- Players can refresh the browser without losing their registration.
- Players can return to the game using a persistent secure session in the same browser.
- Players cannot impersonate another player by changing a URL or client-side data.
- The invitation link should not expose private assignments.
- The invitation link is shown only on the administrator dashboard, never on the public homepage or public game pages.

## 5.2 Player roster

During setup, the administrator can see:
- Player name.
- Join status.

During an active game, players can see the public roster:
- Player name.
- Active or eliminated status.

The roster must never reveal active target assignments or contracts.

---

# 6. Contract management

The administrator creates a custom pool of contracts before starting the game.

There are no built-in contracts or preset mission libraries.

## 6.1 Creating contracts

A contract consists of:
- Contract description.

Examples:
- Get your target to say the word "pineapple."
- Convince your target to give you a high five.
- Get your target to recommend a restaurant.
- Get your target to show you a picture on their phone.
- Get your target to tell you a childhood story.

**Acceptance criteria:**
- The administrator can add contracts.
- The administrator can edit contracts.
- The administrator can delete contracts.
- Contracts are displayed in a simple list.
- Contracts support ordinary text and punctuation.
- Empty contracts cannot be saved.
- Duplicate contracts are allowed.
- The administrator can add contracts individually.
- The administrator can paste multiple contracts into a multiline input, with one contract per line.
- There is no requirement for contract categories, difficulty levels, or scoring.

## 6.2 Contract assignment

At the beginning of the game, contracts are randomly assigned to players.

Rules:
- The game can only start if there are at least as many contracts as players.
- Each player receives one contract.
- Each contract is assigned to at most one player. Contracts are never reused.
- If there are more contracts than players, a random subset is assigned and the rest go unused.
- Each contract entry is separate, even if two entries have identical text.
- Contract assignment is independent of target assignment.
- Players cannot see other players' contracts.
- Because the assassin takes over the eliminated player's contract, no two active players ever hold the same contract entry.

Contracts are associated with the player's current target assignment.

When a player eliminates their target, they inherit the eliminated player's contract along with their next target.

**Example:**

- Alice targets Bob with Contract A.
- Bob targets Charlie with Contract B.
- Charlie targets David with Contract C.
- David targets Alice with Contract D.

Alice eliminates Bob.

Alice now targets Charlie and inherits Contract B.

Alice must complete Contract B against Charlie.

**Acceptance criteria:**
- Contracts are randomly assigned.
- Every player has exactly one contract.
- No contract entry is assigned to more than one player.
- The game cannot start with fewer contracts than players.
- Contracts are assigned independently from targets.
- Contracts cannot be edited after the game starts.
- Players cannot select or modify their own contracts.
- When a player eliminates their target, they inherit that player's contract.
- The contract must remain correctly associated with the inherited target.

---

# 7. Target assignment and elimination engine

This is the most important part of the application.

The game engine must be implemented and thoroughly tested independently before any UI development begins.

## 7.1 Initial target assignment

All players form one continuous circular elimination chain.

Example:

Alice → Bob → Charlie → David → Alice

Each player has:
- One target.
- One contract associated with that target.

**Acceptance criteria:**
- Every active player has exactly one target.
- Every active player is targeted by exactly one other player.
- No player targets themselves.
- All players belong to one continuous cycle.
- The cycle is randomized when the game starts.
- Target assignment happens on the server.
- Assignment must not be predictable from player IDs, join order, or display names.

## 7.2 Assassination submission

Assassinations use an honor system.

When a player successfully completes their contract, they open their dashboard and select:

**"Assassinate Target"**

The application displays a confirmation prompt:

"Have you successfully completed your contract against [Target Name]?"

The player confirms.

The assassination happens immediately.

There is:
- No pending elimination request.
- No target confirmation.
- No evidence submission.
- No dispute process.
- No notification to the eliminated player.

**Acceptance criteria:**
- Only a player's currently assigned target can be eliminated.
- A player cannot eliminate themselves.
- A player cannot eliminate someone who has already been eliminated.
- A player cannot submit multiple simultaneous assassinations.
- A player cannot submit an assassination after being eliminated.
- A successful submission immediately updates the game state.
- The server validates every assassination.
- The operation must be atomic and idempotent.
- The player receives confirmation that the assassination succeeded.
- Confirmed assassinations cannot be undone by anyone.

### Stale and repeated submissions

A confirmation applies only to the exact target and contract the player saw when they confirmed, never to whatever assignment they hold when the request arrives.

- **Retry:** If the same confirmation is submitted again (for example, a double tap or a network retry), the server returns the original successful result and changes nothing.
- **Stale:** If the player's assignment changed after they loaded the page, the server rejects the submission and tells the player to refresh.
- **Concurrent actions:** Submissions in the same game are processed one at a time in the order they commit.

**Example:** Alice targets Bob, and Bob targets Charlie.
- If Alice eliminates Bob first, Bob's pending submission against Charlie fails because Bob is eliminated.
- If Bob eliminates Charlie first, Bob now targets Charlie's old target with Charlie's old contract. Alice can still eliminate Bob, and she inherits Bob's **updated** target and contract.

## 7.3 Target inheritance

This is the core game mechanic.

Suppose:

Alice → Bob → Charlie → David → Alice

Alice assassinates Bob.

The new chain becomes:

Alice → Charlie → David → Alice

Alice inherits Bob's target and contract.

Bob becomes eliminated.

**Acceptance criteria:**
- The assassin inherits the eliminated player's target.
- The assassin inherits the eliminated player's contract.
- The eliminated player is removed from the active target chain.
- The chain remains continuous.
- No active player can target an eliminated player.
- The operation must be atomic.
- No assignments can be duplicated or lost.
- The elimination history records the assassin, eliminated player, contract, and timestamp.

## 7.4 Final player

When only one active player remains, the game ends automatically.

The remaining player is the winner.

When two players remain, they target each other. When one eliminates the other, the eliminated player's target would be the assassin, so the assassin does not inherit a target or contract.

**Acceptance criteria:**
- The final elimination is recorded with the contract that was just completed.
- The game automatically changes to Completed in the same atomic operation as the final elimination.
- The final player is recorded as the winner.
- The winner is left with no target and no contract. A player never targets themselves.
- The final leaderboard is generated.
- The game results become publicly accessible.

---

# 8. Player dashboard

The player dashboard is the primary application screen.

It should be simple and optimized for mobile devices.

## 8.1 Active player dashboard

Display:

**Game information**
- Game name.
- Game status.
- Number of active players.

**My assignment**
- My target's name.
- My assigned contract.
- An "Assassinate Target" button.

**Additional information**
- My current elimination count.
- My active or eliminated status.

The target and contract should be the most visually prominent elements.

**Acceptance criteria:**
- The target and contract are visible immediately when opening the dashboard.
- Players cannot see other players' active assignments.
- The dashboard updates when the player refreshes.
- The dashboard reflects the current game state.
- The dashboard works on mobile screens without horizontal scrolling.

## 8.2 Eliminated player dashboard

After being eliminated, the player should see a simple message:

"WASTED"

Display:
- Who eliminated them.
- When they were eliminated.
- The eliminations they made before being eliminated.
- A link to return to the homepage.

The eliminated player cannot submit further assassinations.

The eliminated player does not receive spectator privileges in the MVP.

**Acceptance criteria:**
- Eliminated players can still access their game.
- Their dashboard clearly indicates their eliminated status.
- They cannot see their assassin's current target or contract.
- They cannot submit additional assassinations.

## 8.3 Refresh behavior

There are no notifications.

Players are responsible for refreshing their dashboards to see updated game state.

**Acceptance criteria:**
- A player who has been eliminated sees their eliminated status after refreshing.
- A player who successfully assassinates someone sees their inherited target and contract immediately.
- Refreshing never resets game state.
- Reopening the browser restores the player's session.
- No push notifications, email notifications, or in-app notification systems are required.

---

# 9. Public roster

During an active game, players can see the public player roster.

Display:
- Player name.
- Active or eliminated status.

Do not display:
- Active targets.
- Active contracts.
- Assignment relationships.
- Private player information.

**Acceptance criteria:**
- The roster is publicly accessible to anyone who visits the site.
- The roster updates when refreshed.
- Eliminated players remain visible.
- No secret assignments are exposed.

There is no public leaderboard during an active game.

---

# 10. Historical games and homepage

The homepage should serve as both the game lobby and the historical game archive.

All completed games should be preserved and accessible.

This is an important feature.

## 10.1 Homepage

All games are public. Anyone who visits the site can see every game that has not been deleted.

The homepage should contain two main sections:

**Active Games**
- List of games currently in setup or active state.
- Display game name.
- Display game status.
- Display the number of players.
- Anyone can open a game's public page.
- If the current browser is a player or administrator in the game, link to their dashboard.
- Do not display invitation links. Invitation links are shown only on the administrator dashboard.

**Past Games**
- List of completed games.
- Display game name.
- Display completion date.
- Display winner.
- Display number of participants.

Cancelled games are also shown, with a clear Cancelled label, sorted by cancellation date.

**Acceptance criteria:**
- The homepage displays active games.
- The homepage displays historical completed games.
- Historical games are sorted by completion date, newest first.
- Cancelled games are distinguishable from completed games.
- Historical games are accessible without affecting their original game state.
- Completed games cannot be modified.
- Historical games remain available indefinitely, subject to normal data retention policies.
- Games deleted by the super administrator are not shown.

## 10.2 Historical game details

When anyone selects a completed game, they can view the final results.

Players are ranked by survival order. The winner is ranked 1st, the last player eliminated is ranked 2nd, and so on; the first player eliminated is ranked last. Elimination count is shown only as a stat and does not affect rank.

Display:

**Game summary**
- Game name.
- Date started.
- Date completed.
- Winner.
- Total participants.

**Final leaderboard**
- Final player ranking (survival order).
- Player names.
- Number of eliminations (stat only).
- Winner designation.

**Elimination history**
- Who eliminated whom.
- Which contract was completed.
- Timestamp of each elimination.

Example, using the starting chain Alice → Bob → Charlie → David → Alice:

Elimination timeline:

1. Alice eliminated Bob. Alice now targets Charlie.
2. Charlie eliminated David. Charlie now targets Alice.
3. Alice eliminated Charlie. Alice wins.

A game with N players always has exactly N − 1 eliminations.

| Rank | Player | Eliminations |
|---|---|---:|
| 1 | Alice | 2 |
| 2 | Charlie | 1 |
| 3 | David | 0 |
| 4 | Bob | 0 |

**Acceptance criteria:**
- Every completed game has a historical results page.
- Anyone can access the results.
- The final leaderboard and elimination history are visible only after completion. During an active game, only the public roster is shown.
- The elimination history is preserved.
- Contracts associated with eliminations are preserved.
- Results cannot be modified after completion.
- Historical results do not reveal any information about other active games.

---

# 11. Administrator dashboard

Keep the administrator dashboard minimal.

## 11.1 Setup dashboard

Display:
- Game name.
- Invitation link.
- Player roster.
- Contract pool.
- Start game button.

Allow:
- Adding contracts.
- Editing contracts.
- Deleting contracts.
- Removing players.
- Copying the invitation link.
- Starting the game.
- Cancelling the game.

## 11.2 Active game dashboard

Display:
- Game name.
- Number of active players.
- Number of eliminated players.
- Public player roster.
- Game status.
- Every active player's target and contract, collapsed until the administrator opens them.

Allow:
- Replacing an active player's contract. The replacement is saved as a new contract, so a confirmation of the old one is rejected as stale, and the player sees an "Updated by the Boss" label.
- Cancelling the game ("End Game"). The game ends with no winner.

Do not provide:
- Target reassignment.
- Dispute resolution.
- Manual elimination approval.
- Undoing eliminations.

## 11.3 Super administrator dashboard

Display:
- Every game that has not been deleted, grouped by status.
- Deleted games in a collapsed "Busted" section at the end, so their records can still be opened.

Allow, for any game:
- Opening the game's administrator dashboard (11.1 or 11.2).
- Generating a new administrator link (setup and active games only).
- Deleting the game (hides it; data is kept).

The super administrator dashboard itself never displays targets or contracts. They appear only on a game's administrator dashboard.

---

# 12. Game settings

Keep configuration minimal.

| Setting | Default | Required |
|---|---|---|
| Game name | Assassin Game | Yes |
| Minimum players | 3 | Fixed |
| Maximum players | 100 | System limit |
| Contracts | Admin-defined, at least one per player | Yes |
| Target assignment | Random circular loop | Fixed |
| Contract assignment | Random | Fixed |
| Elimination confirmation | Immediate honor system | Fixed |
| Late joining | Disabled | Fixed |

No additional settings are required for the MVP.

---

# 13. UI/UX requirements

The application should be mobile-first.

Most users will interact with the application on their phones.

## Design principles

- Styled after GTA 6's Vice City: night-time dark background, neon pink and sunset gradients, heavy condensed uppercase headlines, and game language (eliminated players are "WASTED", the winner gets "MISSION PASSED", the admin is the "Boss", players are the "crew", the super admin is the "Kingpin", deleted games are "Busted"). Copy is original and only nods to the game; no game logos, artwork or licensed fonts are used. The header reads "Fallbrook, California" and the homepage opens with "Someone in this Airbnb is going to be WASTED."
- Clean, readable interface underneath the theme. Required wording such as "Assassinate Target" and the confirmation question stays exactly as specified.
- Minimal navigation.
- Large touch-friendly buttons.
- Clear typography.
- Target and contract are visually prominent.
- Responsive design.
- Dark mode only.
- No unnecessary animations.
- No advertisements.
- No complicated onboarding.

## Required screens

1. Homepage / Game archive.
2. Create game.
3. Join game.
4. Admin setup dashboard.
5. Contract management.
6. Player dashboard.
7. Assassination confirmation.
8. Eliminated player dashboard.
9. Completed game leaderboard.
10. Historical game details.
11. Public game page (roster and status, or results when finished).
12. Super administrator sign-in and dashboard.

Prioritize the player dashboard and game engine.

---

# 14. Security and data integrity

Secret assignments are fundamental to the game.

The application must enforce privacy on the server, not just hide information in the UI.

**Acceptance criteria:**
- Target assignments are stored server-side.
- Players can only retrieve their own active assignment.
- Players cannot retrieve another player's assignment by changing API parameters or URLs.
- Contracts associated with other players are private during active games.
- Administrator and super administrator permissions are enforced server-side.
- Elimination processing is transactional.
- Players cannot assassinate anyone other than their assigned target.
- Session tokens are secure and unguessable.
- Game invitation codes and administrator links have sufficient randomness.
- The super administrator code is stored only as a server setting, never in client code or the database.
- Game data is isolated between different games.
- Eliminated players cannot regain active status by refreshing or reopening the app.
- Game names, rosters and statuses are publicly readable at all times. Results become publicly readable after completion or cancellation.
- Invitation links are never exposed on public pages.
- Completed game data is immutable.

---

# 15. Technical constraints

Prioritize simplicity, low maintenance, and reliability.

## Application
- Mobile-first responsive web application.
- Must work in Safari on iOS.
- Must work in Chrome on Android.
- PWA support is optional.
- No native mobile applications.
- No GPS permissions.
- No camera permissions.
- No chat.
- No background tracking.

## Backend
- Persistent database.
- Server-side target assignment.
- Server-side contract assignment.
- Server-side elimination processing.
- Secure player sessions.
- Role-based access control.
- No real-time updates required.
- Refresh-based state updates are sufficient.

## Reliability
- Browser refresh must not reset the game.
- Reopening the application in the same browser must restore the player's session.
- Concurrent assassinations must not corrupt assignments.
- Elimination operations must be atomic and idempotent.
- Failed operations must not leave inconsistent target chains.
- Completed game history must be preserved.

---

# 16. Data model

The data model is defined in `docs/TECHNICAL_DESIGN.md`. It covers games, players, contracts, eliminations, browser sessions, game administrators and the super administrator, plus the database constraints that keep the target chain consistent.

---

# 17. Explicitly out of scope

Do NOT implement the following:

- Team-based gameplay.
- Team scoring.
- Spectator mode.
- Public leaderboard during active games.
- General preset contract libraries.
- Adding contracts to the pool after game start. (Replacing an active player's contract is allowed.)
- GPS tracking.
- Safe zones.
- Safe hours.
- Maps.
- Chat or messaging.
- Friend lists.
- Social profiles.
- Payments or subscriptions.
- Advertisements.
- Joining a game without an invitation link.
- Multiple simultaneous targets.
- Multiple simultaneous contracts.
- Complex achievements.
- AI-generated contracts.
- Native iOS or Android applications.
- Push notifications.
- Email notifications.
- SMS notifications.
- Cross-device session recovery for players.
- Undoing or reversing eliminations.
- Voluntary forfeit or dropping out of an active game.
- Contract reuse.
- Permanently deleting games.
- Game administrators playing in games they administer.
