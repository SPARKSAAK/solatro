# Solatro

A minimalist, tactile web adaptation of **Solatro** — a single-player poker solitaire roguelike built with **Vite**, **React 19**, **TypeScript**, and **Tailwind CSS v4**.

> **Note:** This repository currently contains the playable **Solo Solatro** client-side web app only. **Solatro: Showdown** (real-time multiplayer) is planned and is not yet included in this codebase.

## Solo Solatro (Implemented)

- **54-card deck** (52 standard cards + 2 Joker wildcards) with an **8-card hand**
- **3 Plays & 3 Discards** per round (select 1–5 cards each)
- **Live poker hand preview** with Ace-low straights (`A-2-3-4-5`) and optimal Joker wildcard assignment
- **Joker push-your-luck banking:** Drawing your 1st Joker banks it in a dedicated wildcard slot and deals a replacement; drawing a 2nd Joker while holding one destroys both
- **Escalating targets:** Rounds start at `25` and climb by `+25` each round
- **Bonus Shoppe** (spend Excess Points = Score − Target, max 1 owned per item):
  - Extra Card, Extra Discard, Extra Hand, Pocket Points (+25), Double Score, Shield
- **Tactile polish:** Synthesized Web Audio API sound effects (with mute toggle), local best-stats persistence, rank/suit sorting, and keyboard shortcuts (`Enter` to start/play, `Escape` to clear selection or close rules)

## Solatro: Showdown (Planned — Not Yet in This Repo)

The planned multiplayer companion mode will add:
- **2–4 player** real-time simultaneous play
- **Boss rounds** with round modifiers
- **Sabotage tokens** and Joker push-your-luck traps
- **7-Round Match** and **Single-Deck Duel** formats

## Local Setup

Requirements: **Node.js 20.19+** (or **22.12+**) and `npm`.

```bash
npm install
npm run dev
```

Open `http://localhost:3000` in your browser.

No environment variables are required to run Solo Solatro locally. See [`.env.example`](.env.example) for details.

### Scripts

```bash
npm run dev      # Start Vite dev server on port 3000
npm run lint     # Type-check with tsc --noEmit
npm test         # Run unit tests (poker evaluator & game engine)
npm run build    # Build production bundle into dist/
npm run preview  # Preview the production build locally
```

## Supabase Setup (Future Showdown Mode)

The current Solo Solatro build does **not** connect to Supabase. Once **Solatro: Showdown** is added to this repo, configure these environment variables in `.env.local` (and in your hosting provider):

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only; never expose to the client)

Never commit `.env` or `.env.local` files to version control.

## Deploying to Vercel

This repository includes a [`vercel.json`](vercel.json) configured for a static Vite SPA build (`dist/`):

1. Import `SPARKSAAK/solatro` in the Vercel dashboard via the GitHub integration.
2. Confirm the detected settings (`Framework: Vite`, `Build Command: npm run build`, `Output Directory: dist`).
3. No environment variables are required for the current Solo Solatro build.
4. Deploy.

## Attribution

Original **Solatro** tabletop ruleset created by **TechDweeb (DiceDweeb)**.
