import React, { useState } from 'react';
import { SlidersHorizontal, Volume2, VolumeX } from 'lucide-react';
import { BestStats, Card } from '../game/types';
import { PlayingCard } from './PlayingCard';

const SHOWCASE_CARDS: Card[] = [
  { id: 'title-10', isJoker: false, suit: 'spades', rank: 10 },
  { id: 'title-11', isJoker: false, suit: 'spades', rank: 11 },
  { id: 'title-joker', isJoker: true, jokerIndex: 1 },
  { id: 'title-13', isJoker: false, suit: 'spades', rank: 13 },
  { id: 'title-14', isJoker: false, suit: 'spades', rank: 14 },
];

const FAN_TRANSFORMS = [
  { rotate: -13, x: -16, y: 18 },
  { rotate: -6.5, x: -6, y: 6 },
  { rotate: 0, x: 0, y: 0 },
  { rotate: 6.5, x: 6, y: 6 },
  { rotate: 13, x: 16, y: 18 },
];

export function TitleScreen({
  onStart,
  onOpenShowdown,
  onOpenRoom,
  onOpenRules,
  bestStats,
  muted,
  onToggleMute,
}: {
  onStart: () => void;
  onOpenShowdown: () => void;
  onOpenRoom: () => void;
  onOpenRules: () => void;
  bestStats: BestStats;
  muted: boolean;
  onToggleMute: () => void;
}) {
  const [fanned, setFanned] = useState(false);

  return (
    <main className="min-h-screen w-full solatro-table-surface solatro-felt-grain flex flex-col justify-between px-6 py-8 sm:px-10 sm:py-10 relative overflow-hidden">
      {/* Subtle framed table hairline */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 sm:inset-7 rounded-[24px] border border-[#24334F]/55"
      />

      {/* Quiet top bar: wordmark on left, best score + mute toggle on right */}
      <div className="relative z-10 flex items-center justify-between max-w-5xl w-full mx-auto px-2">
        <div className="flex items-center gap-2.5">
          <svg viewBox="0 0 24 24" className="w-5 h-5 text-[#E6B84C]" aria-hidden="true">
            <path d="M12 2L20 12L12 22L4 12L12 2Z" fill="currentColor" fillOpacity="0.18" stroke="currentColor" strokeWidth="1.8" />
            <circle cx="12" cy="12" r="2.2" fill="currentColor" />
          </svg>
          <span
            className="text-[15px] font-bold tracking-[0.2em] text-[#F1EDE4]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            SOLATRO
          </span>
        </div>

        <div className="flex items-center gap-3">
          {bestStats.bestRound > 0 && (
            <div className="hidden sm:flex items-center gap-2.5 text-[13px] text-[#9FB0CB] tabular-nums">
              <span>Best Round {bestStats.bestRound}</span>
              <span aria-hidden="true" className="text-[#46597A]">·</span>
              <span>Top Score {bestStats.bestTotalScore}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            title={muted ? 'Unmute sound' : 'Mute sound'}
            data-testid="title-mute-btn"
            className="w-9 h-9 rounded-[9px] flex items-center justify-center bg-[#152036] border border-[#2A3B5B] text-[#B7C6DD] hover:text-[#FBF8F1] hover:border-[#3A4F78] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]"
          >
            {muted ? <VolumeX className="w-4 h-4" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
          </button>
        </div>
      </div>

      {/* Interactive Centerpiece */}
      <div className="relative z-10 flex flex-col items-center justify-center text-center my-auto py-8">
        {/* Fanned Showcase Hand */}
        <div
          className="flex items-end justify-center mb-9 sm:mb-11 h-[156px] sm:h-[172px] select-none"
          onMouseEnter={() => setFanned(true)}
          onMouseLeave={() => setFanned(false)}
          aria-hidden="true"
        >
          {SHOWCASE_CARDS.map((card, i) => {
            const t = FAN_TRANSFORMS[i];
            const spread = fanned ? 1.38 : 1;
            const lift = fanned && i === 2 ? -12 : fanned ? -4 : 0;
            return (
              <div
                key={card.id}
                className="transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] -mx-4 sm:-mx-3"
                style={{
                  transform: `translate3d(${t.x * (spread - 1)}px, ${t.y + lift}px, 0) rotate(${t.rotate * spread}deg)`,
                  zIndex: i === 2 ? 15 : 10 - Math.abs(i - 2),
                }}
              >
                <PlayingCard
                  card={card}
                  size="lg"
                  wildAsLabel={card.isJoker ? 'Q♠' : null}
                  className="hidden sm:block"
                />
                <PlayingCard
                  card={card}
                  size="sm"
                  wildAsLabel={card.isJoker ? 'Q♠' : null}
                  className="sm:hidden"
                />
              </div>
            );
          })}
        </div>

        {/* Custom SVG Title Emblem */}
        <div className="flex flex-col items-center">
          <h1
            className="text-[clamp(3rem,7vw,5rem)] font-extrabold tracking-[-0.03em] leading-[0.98] text-[#FBF8F1]"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Solatro
          </h1>
          <div className="mt-3 flex items-center gap-3 text-[13px] text-[#9FB0CB] tracking-wide">
            <span className="h-px w-8 bg-[#E6B84C]/55" aria-hidden="true" />
            <span>Solo · Duel · 2–4 Player Poker Showdown</span>
            <span className="h-px w-8 bg-[#E6B84C]/55" aria-hidden="true" />
          </div>
        </div>

        {/* Primary & Secondary Actions */}
        <div className="mt-9 flex flex-col sm:flex-row flex-wrap justify-center items-center gap-3.5">
          <button
            type="button"
            data-testid="open-showdown-btn"
            onClick={onOpenShowdown}
            className="px-8 py-3.5 rounded-[10px] bg-[#E6B84C] text-[#0B1221] font-bold text-[15px] tracking-[0.01em] shadow-[0_3px_0_#B88A26,0_12px_26px_-8px_rgba(230,184,76,0.45)] hover:bg-[#F0C764] active:translate-y-[1px] active:shadow-[0_2px_0_#B88A26] transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBF8F1] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0B1221]"
          >
            Showdown Multiplayer
          </button>

          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-7 py-3.5 rounded-[10px] bg-[#1C2A45] border border-[#E6B84C]/45 text-[#FBF8F1] font-bold text-[14px] hover:bg-[#233456] hover:border-[#E6B84C] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]"
          >
            Play Solo
          </button>

          <button
            type="button"
            data-testid="open-room-modal-btn"
            onClick={onOpenRoom}
            className="inline-flex items-center gap-2 px-6 py-3.5 rounded-[10px] bg-[#1A2843] border border-[#E6B84C]/45 text-[#F2D27E] font-semibold text-[14px] hover:bg-[#223457] hover:border-[#E6B84C]/70 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]"
          >
            <SlidersHorizontal className="w-4 h-4" aria-hidden="true" />
            <span>Create Room</span>
          </button>

          <button
            type="button"
            onClick={onOpenRules}
            className="px-6 py-3.5 rounded-[10px] bg-[#152036] border border-[#2A3B5B] text-[#DCE4F0] font-semibold text-[14px] hover:bg-[#1C2A45] hover:border-[#3A4F78] transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]"
          >
            Scoring &amp; Rules
          </button>
        </div>

        {bestStats.bestRound > 0 && (
          <div className="sm:hidden mt-6 flex items-center gap-2 text-[12px] text-[#9FB0CB] tabular-nums">
            <span>Best Round {bestStats.bestRound}</span>
            <span aria-hidden="true" className="text-[#46597A]">·</span>
            <span>Top Score {bestStats.bestTotalScore}</span>
          </div>
        )}
      </div>

      {/* Flat borderless bottom control hint */}
      <footer className="relative z-10 text-center text-[12px] text-[#7D90B0] tracking-wide px-2">
        54-card deck · 8-card hand · 7-Round Match, 2P Duel &amp; 2–4P Showdown · Press Enter to start
      </footer>
    </main>
  );
}
