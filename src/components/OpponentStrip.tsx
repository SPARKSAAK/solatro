import React from 'react';
import { Bot, CheckCircle2, Shield, Skull, Sparkles, Zap } from 'lucide-react';
import { getEffectiveRoundParams } from '../game/showdownRules';
import {
  BossModifierId,
  SABOTAGE_TOKEN_MAP,
  ShowdownPlayer,
} from '../game/showdownTypes';
import { Card, isRedSuit, RANK_LABEL, SUIT_SYMBOL } from '../game/types';

function MiniCardFace({ card }: { card: Card }) {
  if (card.isJoker) {
    return (
      <span
        className="inline-flex items-center justify-center px-1.5 h-[30px] rounded-[4px] bg-gradient-to-b from-[#FCF7E8] to-[#EDE0C2] border border-[#C99B30] font-mono font-bold text-[10px] text-[#7D570F] shadow-sm shrink-0"
        title="Joker wildcard"
      >
        ★J
      </span>
    );
  }
  const red = isRedSuit(card.suit);
  return (
    <span
      className={`inline-flex items-center justify-center px-1.5 h-[30px] rounded-[4px] bg-[#FBF8F1] border border-[#DED4C1] font-mono font-bold text-[11px] leading-none shadow-sm shrink-0 ${
        red ? 'text-[#C42E2E]' : 'text-[#182235]'
      }`}
    >
      {RANK_LABEL[card.rank]}
      {SUIT_SYMBOL[card.suit]}
    </span>
  );
}

interface OpponentStripProps {
  opponents: ShowdownPlayer[];
  round: number;
  bossId: BossModifierId | null;
}

export function OpponentStrip({ opponents, round, bossId }: OpponentStripProps) {
  if (opponents.length === 0) return null;

  return (
    <section
      aria-label="Live opponent hands and scores"
      data-testid="opponent-strip"
      className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5"
    >
      {opponents.map((opp) => {
        const params = getEffectiveRoundParams(round, bossId, opp.activeEffects);
        const pct = Math.min(100, (opp.roundScore / Math.max(1, params.target)) * 100);
        const targetMet = opp.roundScore >= params.target;
        const eliminated = opp.status === 'eliminated';

        return (
          <div
            key={opp.id}
            data-testid={`opponent-card-${opp.seatIndex}`}
            className={`rounded-[12px] border p-3 flex flex-col gap-2 transition-colors ${
              eliminated
                ? 'bg-[#121622]/75 border-[#5B2E2E]/60 opacity-75'
                : opp.roundDone
                  ? 'bg-[#131F36] border-[#5FC489]/45'
                  : 'bg-[#121D32]/95 border-[#24334F]'
            }`}
          >
            {/* Row 1: Name, status, score */}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                {opp.isBot ? (
                  <Bot className="w-3.5 h-3.5 text-[#9FC0F5] shrink-0" aria-label="CPU bot" />
                ) : null}
                <span className="text-[13px] font-bold text-[#FBF8F1] truncate">
                  {opp.displayName}
                </span>
                {eliminated && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#E07A6B] bg-[#361A1D] px-1.5 py-0.5 rounded shrink-0">
                    <Skull className="w-3 h-3" aria-hidden="true" />
                    OUT
                  </span>
                )}
                {!eliminated && opp.roundDone && (
                  <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#5FC489] bg-[#163126] px-1.5 py-0.5 rounded shrink-0">
                    <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                    DONE
                  </span>
                )}
              </div>

              <div className="flex items-baseline gap-1 font-mono text-[12px] tabular-nums shrink-0">
                <span className={`font-bold ${targetMet ? 'text-[#E6B84C]' : 'text-[#FBF8F1]'}`}>
                  {opp.roundScore}
                </span>
                <span className="text-[#6F82A3]">/{params.target}</span>
              </div>
            </div>

            {/* Progress bar */}
            <div className="h-1.5 w-full rounded-full bg-[#0B1221] overflow-hidden border border-[#22324D]">
              <div
                className={`h-full origin-left transition-transform duration-300 ${
                  eliminated ? 'bg-[#C85A53]' : targetMet ? 'bg-[#E6B84C]' : 'bg-[#6F93C9]'
                }`}
                style={{ transform: `scaleX(${pct / 100})` }}
              />
            </div>

            {/* Row 2: Total score, plays/discards, Shield, and LIVE Banked Joker */}
            <div className="flex items-center justify-between gap-2 text-[11px] text-[#9FB0CB] tabular-nums">
              <div className="flex items-center gap-2">
                <span>Total <strong className="text-[#DCE4F0] font-mono">{opp.totalScore}</strong></span>
                <span className="text-[#3C4F70]">·</span>
                <span>{opp.playsLeft}P/{opp.discardsLeft}D</span>
                {opp.inventory.shield && (
                  <Shield className="w-3 h-3 text-[#E6B84C]" aria-label="Has Shield" />
                )}
              </div>

              {/* Banked Joker always visible live */}
              {opp.bankedJoker ? (
                <span
                  data-testid={`opponent-joker-${opp.seatIndex}`}
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#E6B84C]/20 border border-[#E6B84C]/55 text-[#F2D27E] font-semibold text-[10px]"
                >
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  Joker
                </span>
              ) : (
                <span className="text-[10px] text-[#5B6D8E]">No Joker</span>
              )}
            </div>

            {/* Active Sabotage Debuffs */}
            {opp.activeEffects.length > 0 && (
              <div className="flex flex-wrap gap-1">
                {opp.activeEffects.map((eff, idx) => {
                  const def = SABOTAGE_TOKEN_MAP[eff.tokenId];
                  return (
                    <span
                      key={`${eff.tokenId}-${idx}`}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#361D22] border border-[#C85A53]/50 text-[10px] font-medium text-[#F5B7B1]"
                    >
                      <Zap className="w-2.5 h-2.5" aria-hidden="true" />
                      {def.name} ({def.effectLabel})
                    </span>
                  );
                })}
              </div>
            )}

            {/* Row 3: Live Face-Up Played Hand */}
            <div className="pt-1.5 border-t border-[#1E2B44] min-h-[38px] flex items-center justify-between gap-2">
              {opp.lastPlayedHand ? (
                <>
                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    {opp.lastPlayedHand.cards.map((card, i) => (
                      <MiniCardFace key={`${opp.id}-${card.id}-${i}`} card={card} />
                    ))}
                  </div>
                  <div className="text-right shrink-0 leading-tight">
                    <div className="text-[10px] font-semibold text-[#DCE4F0] whitespace-nowrap">
                      {opp.lastPlayedHand.label}
                    </div>
                    <div className="font-mono text-[11px] font-bold text-[#E6B84C] tabular-nums">
                      +{opp.lastPlayedHand.points}
                      {opp.lastPlayedHand.doubled ? ' (2×)' : ''}
                    </div>
                  </div>
                </>
              ) : (
                <span className="text-[11px] text-[#5B6D8E] italic">
                  {opp.status === 'eliminated'
                    ? 'Eliminated'
                    : `Holding ${opp.handCount} cards — waiting for play`}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}
