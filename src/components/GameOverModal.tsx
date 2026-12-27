import React from 'react';
import { BestStats, GameState } from '../game/types';

export function GameOverModal({
  state,
  bestStats,
  onRestart,
  onTitle,
}: {
  state: GameState;
  bestStats: BestStats;
  onRestart: () => void;
  onTitle: () => void;
}) {
  const shortfall = Math.max(0, state.roundTarget - state.roundScore);
  const isNewBestRound = state.round >= bestStats.bestRound && bestStats.bestRound > 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#050A14]/80"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-title"
    >
      <div className="w-full max-w-md rounded-[16px] bg-[#152036] border border-[#2A3B5B] p-7 text-center shadow-[0_24px_60px_-12px_rgba(0,0,0,0.8)] animate-modal-rise">
        <p className="text-[12px] font-semibold tracking-[0.14em] text-[#E07A6B]">
          ROUND {state.round} TARGET MISSED
        </p>
        <h2
          id="gameover-title"
          className="text-[32px] font-extrabold text-[#FBF8F1] mt-1 tracking-tight"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          Run Over
        </h2>
        <p className="text-[14px] text-[#9FB0CB] mt-1.5 tabular-nums">
          Scored <span className="text-[#F1EDE4] font-semibold">{state.roundScore}</span> of{' '}
          <span className="text-[#F1EDE4] font-semibold">{state.roundTarget}</span>{' '}
          ({shortfall} short)
        </p>

        {/* 3 focused stat tiles */}
        <div className="grid grid-cols-3 gap-3 mt-6">
          <div className="rounded-[10px] bg-[#101829] border border-[#24334F] px-3 py-3.5">
            <div className="text-[11px] text-[#8FA2C1] font-medium">Round</div>
            <div
              className="text-[24px] font-bold text-[#FBF8F1] tabular-nums leading-tight mt-1"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {state.round}
            </div>
            <div className="text-[11px] text-[#7D90B0] mt-0.5 tabular-nums">
              {isNewBestRound ? 'New best' : `Best ${bestStats.bestRound}`}
            </div>
          </div>

          <div className="rounded-[10px] bg-[#101829] border border-[#24334F] px-3 py-3.5">
            <div className="text-[11px] text-[#8FA2C1] font-medium">Total Score</div>
            <div
              className="text-[24px] font-bold text-[#E6B84C] tabular-nums leading-tight mt-1"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {state.totalScore}
            </div>
            <div className="text-[11px] text-[#7D90B0] mt-0.5 tabular-nums">
              Best {bestStats.bestTotalScore}
            </div>
          </div>

          <div className="rounded-[10px] bg-[#101829] border border-[#24334F] px-3 py-3.5">
            <div className="text-[11px] text-[#8FA2C1] font-medium">Best Hand</div>
            <div
              className="text-[18px] font-bold text-[#FBF8F1] tabular-nums leading-tight mt-1.5"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {state.bestHandPlayed ? state.bestHandPlayed.points : 0}
            </div>
            <div className="text-[11px] text-[#7D90B0] mt-0.5 truncate">
              {state.bestHandPlayed ? state.bestHandPlayed.label : '—'}
            </div>
          </div>
        </div>

        <div className="mt-7 flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onRestart}
            className="w-full py-3 rounded-[10px] bg-[#E6B84C] text-[#0B1221] font-bold text-[15px] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] active:translate-y-[1px] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBF8F1]"
          >
            Play Again
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="w-full py-2.5 rounded-[10px] text-[#9FB0CB] font-medium text-[14px] hover:text-[#FBF8F1] hover:bg-[#1B2843] transition-colors cursor-pointer"
          >
            Return to Title
          </button>
        </div>
      </div>
    </div>
  );
}
