# SKYFORGE — 3D Flight Assembly Game

**Game motto:** *Read it right. Build it right. Fly it high.*

This is a Next.js + React Three Fiber game. You read the flight manual, put together an AERO-180 trainer aircraft in a 3D hangar, and launch it on a test flight.
If every step matches the manual, the aircraft takes off, climbs and flies a circuit. Each mistake causes its own failure, and the accident investigation explains every one of them.

## Run it

```bash
npm install
npm run dev          # http://localhost:3000
npm run build        # static export to ./out (deploy anywhere)
RELATIVE_ASSETS=1 npx next build --webpack   # export that also runs from a sub-folder
```

Requires Node 18.18+ (tested on Node 22, Next 16, React 19, three r187).

## Leaderboard (Supabase)

At the briefing, every player enters a **name** and a **division**. When a campaign ends, the run is saved with these fields:

| column | meaning |
|---|---|
| `player_name`, `division` | from the briefing form (remembered in this browser) |
| `success` | did the aircraft fly |
| `completion_pct` | % of the 20 assembly decisions done right (best try) |
| `attempts` | tries used (1–3) |
| `duration_seconds` | from entering the hangar to the last flight |
| `score`, `manual_peeks` | 1000 − 300 per extra try − 50 per manual look |

Ranking order: flew first → completion % → fewest tries → fastest time. The board can be filtered by division.

**Rules enforced**

- **One campaign per player** (name + division, case-insensitive), with a **maximum of 3 tries**. A try is counted the moment the aircraft rolls out. Refreshing the page does not give the try back.
- After a successful flight, or after 3 crashes, that player is blocked from playing again.
- Every try is logged in `flight_attempts`. The `player_status()` RPC returns the tries used and whether the player is finished. A unique index allows only one leaderboard row per player.
- Every manual look after the briefing costs **50 points** and shows a toast. The score is shown live in the navbar.

**Navbar.** It is visible on every screen and shows the company logo, the player, tries, timer, live score, Manual (−50) and the Leaderboard button.

**Setup**

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste [`supabase/schema.sql`](supabase/schema.sql) and run it. This creates the `leaderboard` and `flight_attempts` tables, the `player_status()` function, RLS policies (insert-only from the browser) and a `leaderboard_best` view. *(This is already applied to the `skyforge` project.)*
3. `.env.local` is already filled in for the `skyforge` project. For another project, copy `.env.example` to `.env.local` and fill in **Project URL** and **anon public key** from *Project Settings → API*.
4. Restart `npm run dev`, or rebuild. The `NEXT_PUBLIC_*` values are baked in at build time.

Without these variables the game still works: runs are saved to a local leaderboard in the browser's localStorage, and the board shows "This device only".

## How the game works

1. **Briefing.** Before you start there are two parts: *How the game works* and the *Flight Manual*, which has 10 pages. You must open every page before you can enter the hangar.
2. **Hangar.** There are 9 stations, in order: Landing Gear → Wings → Engine → Propeller → Fuel → Tail & Elevator → Ailerons → Electrical → Pre-flight checklist.
   - Pick one of three look-alike parts. Click the 3D parts table or the cards, then INSTALL, or click the glowing ghost on the aircraft.
   - Make the station's setting: torque, fuel quantity, cable routing, mounting position or checklist switches. Then CONFIRM. A confirmed station is locked.
   - Camera views: Orbit, Front, Side, Top, Rear, Under, Close-up, Parts table and **Cockpit (inside)**. **X-RAY** shows the fuel tanks, control cables, battery and engine inside the aircraft.
   - In the cockpit, preflight items can be clicked in 3D: the fuel selector, flap lever and control lock. The pitot cover is outside, under the left wing.
3. **Test flight.** Cameras: Chase, Side, Cockpit, Tower and Free orbit. A live HUD and an event log run during the flight.
4. **Accident investigation.** It shows the primary cause, then *every* mistake. For each one you see what you chose, the problem it causes, and the fix from the manual.
5. **Success.** The aircraft flies a victory lap with a white smoke trail, party poppers fire confetti, and the run goes to the leaderboard.
6. **3 tries.** Each try starts from a bare fuselage. Opening the manual in the hangar costs 50 points.

## 30 distinct failure modes

Each wrong part or setting maps to its own fault, defined in `lib/gameData.ts`. Each fault has its own flight phase and animation. Some examples:
gear collapse on the roll, runway excursion, prop strike, reversed thrust, too heavy to lift off, wing flutter and separation, spar crack at lift-off, reversed elevator or ailerons, tail-heavy stall, blocked pitot leading to a stall and spin, Jet-A detonation, water in the fuel, fuel starvation in cruise, cracked red-tag tailplane separating, electrical fire, and more.

## Project layout

```
app/                 Next.js app router (page, layout, global CSS)
components/Game.tsx  Canvas + screen switching
components/Hangar.tsx    hangar scene, parts table, ghost/install animation, camera presets
components/Aircraft.tsx  procedural aircraft model, cockpit interior, X-ray, detachable parts
components/FlightScene.tsx airfield, flight cameras, particles (smoke/fire/sparks)
components/UI.tsx    briefing, hangar panels, flight HUD, debrief screens
lib/gameData.ts      manual text, stations, parts, faults (edit here to change the game)
lib/sim.ts           kinematic flight simulation + per-fault crash behaviour
lib/store.ts         zustand game state, build evaluation, tries & score
lib/audio.ts         WebAudio synth (engine, clicks, crash, popper) — no audio files
lib/leaderboard.ts   Supabase client + local fallback, ranking
components/Confetti.tsx  party-popper confetti for the success screen
assets/sonovision-logo.png  company logo shown in the navbar
supabase/schema.sql  table, indexes, RLS policies, best-run view
```
