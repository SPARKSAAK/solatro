import React from 'react';
import { BookOpen, RotateCcw, Shield, Swords, Volume2, VolumeX } from 'lucide-react';
import { GameState } from '../game/types';

export function TableHUD({
  state,
  muted,
  sabotageShake = false,
  onToggleMute,
  onOpenRules,
  onRestart,
}: {
  state: GameState;
  muted: boolean;
  sabotageShake?: boolean;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onRestart: () => void;
}) {
  const progressPct = Math.min(100, (state.roundScore / Math.max(1, state.roundTarget)) * 100);
  const targetMet = state.roundScore >= state.roundTarget;
  const excess = Math.max(0, state.roundScore - state.roundTarget);
  const activePlayer = state.players?.[state.activePlayerIndex] ?? null;
  const opponent = state.players?.[state.activePlayerIndex === 0 ? 1 : 0] ?? null;

  return (
    <header className="w-full max-w-6xl mx-auto px-3 sm:px-6 pt-3 sm:pt-4">
      <div
        className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 sm:gap-5 px-4 py-2.5 sm:px-5 sm:py-3 rounded-[14px] bg-[#152036] border shadow-[0_8px_24px_-12px_rgba(0,0,0,0.65)] transition-colors ${
          sabotageShake
            ? 'border-[#E05252]/80 animate-sabotage-shake'
            : 'border-[#24334F]'
        }`}
      >
        {/* Left: Emblem & Round */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <svg viewBox="0 0 24 24" className="w-4 h-4 text-[#E6B84C]" aria-hidden="true">
              <path
                d="M12 2L20 12L12 22L4 12L12 2Z"
                fill="currentColor"
                fillOpacity="0.2"
                stroke="currentColor"
                strokeWidth="2"
              />
            </svg>
            <span
              className="hidden sm:inline text-[13px] font-bold tracking-[0.18em] text-[#9FB0CB]"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              SOLATRO
            </span>
          </div>

          <span aria-hidden="true" className="hidden sm:inline h-5 w-px bg-[#24334F]" />

          <div className="flex items-baseline gap-1.5">
            <span className="text-[12px] text-[#8FA2C1] font-medium">Round</span>
            <span
              className="text-[22px] sm:text-[24px] font-extrabold text-[#FBF8F1] leading-none tabular-nums"
              style={{ fontFamily: 'var(--font-display)' }}
              data-testid="round-number"
            >
              {state.round}
            </span>
            {state.maxRounds !== null && (
              <span
                className="text-[13px] font-semibold text-[#E6B84C] leading-none tabular-nums"
                data-testid="round-limit"
              >
                /{state.maxRounds}
              </span>
            )}
          </div>

          {activePlayer && opponent && (
            <div
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-[7px] bg-[#101829] border border-[#2C3F63] text-[11px] font-semibold text-[#F2D27E] whitespace-nowrap"
              data-testid="duel-hud-badge"
            >
              <Swords className="w-3 h-3 text-[#E6B84C]" aria-hidden="true" />
              <span>{activePlayer.name}</span>
              <span className="text-[#5C6F91]">vs</span>
              <span className="text-[#B7C6DD] tabular-nums">
                {opponent.name} ({opponent.totalScore})
              </span>
            </div>
          )}
        </div>

        {/* Center: Target Score Meter */}
        <div className="order-3 sm:order-2 w-full sm:w-auto sm:flex-1 sm:max-w-md flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between gap-2 text-[13px]">
            <div className="flex items-baseline gap-1.5 tabular-nums">
              <span className="text-[#8FA2C1] text-[12px]">Score</span>
              <span
                className={`text-[18px] font-bold leading-none ${targetMet ? 'text-[#E6B84C]' : 'text-[#FBF8F1]'}`}
                style={{ fontFamily: 'var(--font-display)' }}
                data-testid="round-score"
              >
                {state.roundScore}
              </span>
              <span className="text-[#6F82A3] text-[13px]" data-testid="round-target">
                / {state.roundTarget}
              </span>
            </div>

            <div className="flex items-center gap-2.5 text-[12px] tabular-nums">
              {state.inventory.double_score && state.doubleScoreArmed && (
                <span className="font-mono font-bold text-[#E6B84C]">2× Armed</span>
              )}
              {state.inventory.shield && (
                <span className="inline-flex items-center gap-1 text-[#DCE4F0] font-medium">
                  <Shield className="w-3.5 h-3.5 text-[#E6B84C]" aria-hidden="true" />
                  <span>Shield</span>
                </span>
              )}
              {targetMet ? (
                <span className="font-semibold text-[#E6B84C]">
                  {excess > 0 ? `+${excess} excess` : 'Target met'}
                </span>
              ) : (
                <span className="text-[#8FA2C1]">
                  {state.roundTarget - state.roundScore} to go
                </span>
              )}
            </div>
          </div>

          <div
            className="h-2 w-full rounded-full bg-[#0C1425] overflow-hidden border border-[#22324D]"
            role="progressbar"
            aria-valuenow={state.roundScore}
            aria-valuemin={0}
            aria-valuemax={state.roundTarget}
            aria-label={`Round score ${state.roundScore} out of target ${state.roundTarget}`}
          >
            <div
              className={`h-full transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] origin-left ${
                targetMet ? 'bg-[#E6B84C]' : 'bg-[#6F93C9]'
              }`}
              style={{ transform: `scaleX(${progressPct / 100})` }}
            />
          </div>
        </div>

        {/* Right: Utility Controls */}
        <div className="order-2 sm:order-3 flex items-center gap-1.5 shrink-0">
          <div className="hidden lg:flex items-baseline gap-1.5 mr-2 text-[12px] text-[#8FA2C1] tabular-nums">
            <span>Total</span>
            <span className="font-mono font-semibold text-[#DCE4F0]">{state.totalScore}</span>
          </div>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenRules();
            }}
            tabIndex={-1}
            aria-label="Open scoring table and rules"
            title="Scoring & Rules"
            className="w-9 h-9 rounded-[8px] flex items-center justify-center bg-[#101829] border border-[#24334F] text-[#B7C6DD] hover:text-[#FBF8F1] hover:border-[#3A4F78] transition-colors cursor-pointer"
          >
            <BookOpen className="w-4 h-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-pressed={muted}
            aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
            title={muted ? 'Unmute sound' : 'Mute sound'}
            data-testid="hud-mute-btn"
            className="w-9 h-9 rounded-[8px] flex items-center justify-center bg-[#101829] border border-[#24334F] text-[#B7C6DD] hover:text-[#FBF8F1] hover:border-[#3A4F78] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]"
          >
            {muted ? <VolumeX className="w-4 h-4" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            tabIndex={-1}
            aria-label="Restart new run"
            title="New Run"
            className="w-9 h-9 rounded-[8px] flex items-center justify-center bg-[#101829] border border-[#24334F] text-[#B7C6DD] hover:text-[#FBF8F1] hover:border-[#3A4F78] transition-colors cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Mobile Duel Score Line */}
      {activePlayer && opponent && (
        <div className="md:hidden mt-2 flex items-center justify-between px-3 py-1.5 rounded-[9px] bg-[#101829]/85 border border-[#24334F] text-[11px] font-semibold">
          <span className="inline-flex items-center gap-1.5 text-[#F2D27E]">
            <Swords className="w-3 h-3" aria-hidden="true" />
            {activePlayer.name}&apos;s Turn
          </span>
          <span className="text-[#9FB0CB] tabular-nums">
            {opponent.name}: {opponent.totalScore} pts
          </span>
        </div>
      )}
    </header>
  );
}
