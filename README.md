# ScoreIt — Mobile-First Cricket Scoring & Analytics

Production-quality, local-first cricket scoring application built with **Next.js App Router**, **TypeScript**, **Tailwind CSS**, **shadcn/ui**, **Dexie.js (IndexedDB)**, **Lucide Icons**, and a persistent server sync API (`/api/sync`) with optional **Supabase (PostgreSQL + Phone OTP + Realtime)**.

## Core Capabilities

- **ScoreIt Branding & PWA**: Offline-ready service worker (`public/sw.js`), PWA manifest (`src/app/manifest.ts`), ScoreIt icons, and responsive dark sports UI.
- **Local-First Scoring & Batched Sync**:
  - Every delivery writes immediately to **IndexedDB via Dexie.js** (`src/lib/storage/dexieDb.ts`) with an event queue (`eventId`, monotonic `eventSequence`, retry tracking).
  - Automatic batched synchronization on completed overs, configurable intervals (`1m`, `5m`, `10m`), connectivity restoration, app resume (`visibilitychange`), and manual **Sync Now** via `POST /api/sync` (`src/lib/server/syncServerStore.ts`).
  - Supports **Local-First (Authoritative Device)** with conflict detection and **Live Sync Mode**.
- **Ball-by-Ball Scoring, Mid-Match Rules & Score Corrections**:
  - One-handed scoring keypad (`0, 1, 2, 3, 4, 6`, `Wide`, `No-Ball`, `Bye`, `Leg Bye`, `Wicket`, `Undo`, `Edit Last`, `End Innings`).
  - **Match Settings** inside live scoring allows changing rules mid-game with confirmation diffs and effective-sequence audit history (never silently rewrites past deliveries).
  - **Edit Any Delivery** in ball-by-ball scorecards with automatic full-innings recalculation and permanent correction audit logs.
- **Analytics, Wagon Wheels & Player Ratings**:
  - Interactive 10-zone SVG **Wagon Wheel** with heatmap & innings/batter filters.
  - **Over-by-Over Scoring** and **Run-Rate / Required Run-Rate** graphs, Partnerships, Fall of Wickets, and Player of the Match.
  - Detailed Player Profiles (`/players/[id]`) with Batting, Bowling, Fielding, Career Progression chart, and a transparent **0–100 Player Rating** formula.
  - **Player Comparison** (`/players/compare`) and **11 Filtered Leaderboards** (`/leaderboards`).
  - **Intelligent Team Balancing** with neutral `50/100` defaults for new/guest players.
- **ScoreIt App Tour**:
  - First-login 7-step UI tour highlighting real UI elements with replay via **Profile → Help & Support → Take App Tour Again**.

## Verification

```bash
npm test        # Vitest scoring, rules, team-balancer & sync tests
npm run lint    # ESLint checks
npm run build   # Next.js production build
```
