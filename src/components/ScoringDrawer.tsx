import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { HAND_SCORING_TABLE, SHOP_ITEMS } from '../game/types';

export function ScoringDrawer({
  open,
  onClose,
  activeHandRank,
}: {
  open: boolean;
  onClose: () => void;
  activeHandRank?: string | null;
}) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050A14]/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="scoring-dialog-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[88vh] overflow-y-auto rounded-[16px] bg-[#152036] border border-[#283959] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.75)] animate-modal-rise"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#152036] border-b border-[#24334F]">
          <div>
            <h2
              id="scoring-dialog-title"
              className="text-[19px] font-bold text-[#FBF8F1]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Scoring &amp; Rules
            </h2>
            <p className="text-[13px] text-[#9FB0CB] mt-0.5">
              Solo Solatro hand values, Joker banking, and Bonus Shoppe
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close scoring table"
            className="w-9 h-9 rounded-[8px] flex items-center justify-center text-[#9FB0CB] hover:text-[#FBF8F1] hover:bg-[#1E2C47] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {/* Exact Scoring Table */}
          <section>
            <h3 className="text-[13px] font-semibold text-[#E6B84C] tracking-wide mb-3">
              Poker Hand Scoring Table
            </h3>
            <div className="divide-y divide-[#22324D] border border-[#24334F] rounded-[10px] overflow-hidden bg-[#101829]">
              {HAND_SCORING_TABLE.map((entry) => {
                const isActive = activeHandRank === entry.rank;
                return (
                  <div
                    key={entry.rank}
                    className={`flex items-center justify-between px-4 py-2.5 text-[14px] ${
                      isActive ? 'bg-[#E6B84C]/12' : ''
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-3">
                      <span className={`font-semibold ${isActive ? 'text-[#F2D27E]' : 'text-[#F1EDE4]'}`}>
                        {entry.label}
                      </span>
                      <span className="text-[12px] text-[#8FA2C1]">{entry.shortRule}</span>
                    </div>
                    <span className="font-mono font-bold text-[#E6B84C] tabular-nums ml-4 shrink-0">
                      {entry.points}
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Core Rules */}
          <section className="grid sm:grid-cols-2 gap-4 text-[13px] leading-relaxed text-[#C6D2E4]">
            <div className="p-4 rounded-[10px] bg-[#101829] border border-[#24334F]">
              <h4 className="font-semibold text-[#FBF8F1] mb-1.5">Rounds &amp; Deck</h4>
              <p>
                Play from a 54-card deck (52 standard + 2 Jokers) with an 8-card hand.
                Each round grants 3 Plays and 3 Discards (1–5 cards each). Targets start at
                25 and rise by +25 each round.
              </p>
            </div>

            <div className="p-4 rounded-[10px] bg-[#101829] border border-[#24334F]">
              <h4 className="font-semibold text-[#E6B84C] mb-1.5">Joker Wildcards</h4>
              <p>
                Drawing a Joker banks it in your dedicated wildcard slot and deals a
                replacement. Drawing a 2nd Joker while holding one destroys both. Ace-low
                straights (A-2-3-4-5) and wildcards always form your highest hand.
              </p>
            </div>

            <div className="p-4 rounded-[10px] bg-[#101829] border border-[#24334F] sm:col-span-2">
              <h4 className="font-semibold text-[#FBF8F1] mb-1.5">Room Modes &amp; Sabotage</h4>
              <p>
                Use <strong className="text-[#F2D27E]">Create Room</strong> to toggle{' '}
                <strong>7-Round Match</strong> (win by clearing Round 7) or{' '}
                <strong>Single-Deck 2-Player Duel</strong> (both players share one 54-card deck
                each round vs Rival Bot or Local 2P). In Duel mode, spend Sabotage charges to add
                +15 to your opponent&apos;s target or strip 1 discard.
              </p>
            </div>
          </section>

          {/* Shop Summary */}
          <section>
            <h3 className="text-[13px] font-semibold text-[#E6B84C] tracking-wide mb-2.5">
              Bonus Shoppe (Excess Points = Score − Target)
            </h3>
            <div className="grid sm:grid-cols-2 gap-2 text-[13px]">
              {SHOP_ITEMS.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between px-3.5 py-2 rounded-[8px] bg-[#101829] border border-[#22324D]"
                >
                  <span className="text-[#F1EDE4] font-medium">
                    {item.name}
                    <span className="text-[#8FA2C1] font-normal ml-1.5">· {item.effectLabel}</span>
                  </span>
                  <span className="font-mono font-semibold text-[#E6B84C] tabular-nums ml-2 shrink-0">
                    {item.cost}
                  </span>
                </div>
              ))}
            </div>
            <p className="text-[12px] text-[#8FA2C1] mt-2 leading-relaxed">
              Only one instance of each item may be owned at a time. Purchased items are held in your Bonuses row until you activate them during a round (Shield persists passively until it breaks). Extra Card, Extra Discard, and Extra Hand last for one round only; Double Score toggles on/off for one played hand. Unspent Excess Points expire when the next round begins.
            </p>
          </section>

          {/* Showdown Multiplayer Rules */}
          <section className="p-4 rounded-[10px] bg-[#101829] border border-[#E6B84C]/30 text-[13px] leading-relaxed text-[#C6D2E4]">
            <h3 className="text-[13px] font-semibold text-[#E6B84C] tracking-wide mb-1.5">
              Solatro Showdown (2–4 Players &amp; Bots)
            </h3>
            <p>
              Create or join a room with a 4-letter uppercase code and just a display name.
              All players play simultaneously with face-up played hands and banked Jokers visible live.
              Every 3rd round (3, 6, 9…) opens <strong>Boss Select</strong> where the lowest-scoring survivor picks a house twist.
              During <strong>Shop</strong>, players draft 1 Sabotage token in descending score order (leader picks 1st) with an <strong>Anti-Dogpile Lock</strong> preventing any player from being targeted more than once per shop.
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}
