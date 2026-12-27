# Solatro

A minimalist, tactile web adaptation of **Solatro** — featuring **Solo Solatro**, **7-Round Match**, **Single-Deck 2-Player Duel**, and real-time **Solatro: Showdown** multiplayer built with **Vite**, **React 19**, **TypeScript**, **Tailwind CSS v4**, and **Supabase**.

## Modes Implemented

### Solo Solatro & Room Modes
- **54-card deck** (52 standard cards + 2 Joker wildcards) with an **8-card hand**
- **3 Plays & 3 Discards** per round (select 1–5 cards each)
- **Live poker hand preview** with Ace-low straights (`A-2-3-4-5`) and optimal Joker wildcard assignment
- **Joker push-your-luck banking:** Drawing your 1st Joker banks it in a dedicated wildcard slot and deals a replacement; drawing a 2nd Joker while holding one destroys both
- **Escalating targets:** Rounds start at `25` and climb by `+25` each round
- **Bonus Shoppe** (spend Excess Points = Score − Target, max 1 owned per item):
  - Extra Card, Extra Discard, Extra Hand, Pocket Points (+25), Double Score, Shield
- **Create Room modes:** **7-Round Match** and **Single-Deck 2-Player Duel** (vs Rival Bot or Local 2P) with Sabotage charges
- **Tactile polish:** Synthesized Web Audio API foley (with mute toggle), local best-stats persistence, rank/suit sorting, keyboard shortcuts (`Enter` to start/play, `Escape` to clear selection or close rules), and shareable PNG summary cards

### Solatro: Showdown (2–4 Player Multiplayer & CPU Bots)
- **Zero-friction entry:** 4-letter uppercase room codes, invite links (`?room=CODE`), display-name guest login (Supabase Anonymous Auth), and instant **Local Bot Showdown** fallback
- **State machine:** `LOBBY` → `BOSS_SELECT` (Rounds 3, 6, 9…) → `PLAYING` → `SHOP` (Sabotage Draft) → `GAME_OVER`
- **Formats:** **Last Standing** (elimination until 1 survivor) or **7-Round Match** (toggleable in the lobby), plus a `Round 3 (Boss)` quick-start toggle for testing
- **Simultaneous live play:** Face-up opponent played hands, live scores, and banked Jokers visible in real time
- **Boss rounds:** Catch-up agency lets the lowest-scoring survivor choose among 3 table-wide modifiers (`Broken Hearts`, `Pinched Deal`, `No Redraws`, `High Stakes`, `Cold Pairs`, `Wild Drought`, `House Rake`, `Blitz Round`)
- **Descending Sabotage Draft + Anti-Dogpile Lock:** Leader drafts 1st in `SHOP` (`Pinch`, `Dry Spell`, `House Tax`, `Static`, or `Skip`). Enforced atomically in Postgres RPC and client rules so no player can be targeted more than once per shop
- **CPU bots:** 2–4 player matches with `relaxed`, `balanced`, and `sharp` difficulty bots
- **Shareable podium:** Copy text summary or download a 1200×630 PNG podium card after every Showdown match

## Local Setup

Requirements: **Node.js 20.19+** (or **22.12+**) and `npm`.

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

Solo Solatro, Room Modes, and Local Bot Showdown run completely client-side with **no environment variables required**. See [`.env.example`](.env.example) for live Supabase multiplayer configuration.

### Scripts

```bash
npm run dev      # Start Vite dev server on port 3000
npm run lint     # Type-check with tsc --noEmit
npm test         # Run unit tests (poker evaluator, solo engine, modes, showdown)
npm run build    # Build production bundle into dist/
npm run preview  # Preview the production build locally
```

## Supabase Setup (Live Multi-Device Showdown)

To enable live multi-device Showdown rooms across browsers/devices:

1. Apply the migrations in [`supabase/migrations/`](supabase/migrations/) to your Supabase project.
2. In your Supabase Dashboard under **Authentication → Providers**, enable **Anonymous Sign-Ins**.
3. Configure these Vite environment variables in `.env.local` (and in your hosting provider):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`

Never expose `service_role` keys in `VITE_*` variables, and never commit `.env` or `.env.local` files to version control.

## Deploying to Vercel

This repository includes a [`vercel.json`](vercel.json) configured for a static Vite SPA build (`dist/`):

1. Import `SPARKSAAK/solatro` in the Vercel dashboard via the GitHub integration.
2. Confirm the detected settings (`Framework: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
3. Optionally add `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` for live multi-device Showdown rooms.
4. Deploy.

## Attribution

Original **Solatro** tabletop ruleset created by **TechDweeb (DiceDweeb)**.
