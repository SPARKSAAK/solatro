import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Crown,
  Download,
  Share2,
  SlidersHorizontal,
  Swords,
  Trophy,
  Zap,
} from 'lucide-react';
import { sound } from '../game/audio';
import {
  formatMatchSummaryText,
  getOutcomeMeta,
  renderMatchSummaryPng,
} from '../game/shareCard';
import { BestStats, GameState } from '../game/types';

function copyTextFallback(text: string): boolean {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

export function GameOverModal({
  state,
  bestStats,
  onRestart,
  onOpenRoom,
  onTitle,
}: {
  state: GameState;
  bestStats: BestStats;
  onRestart: () => void;
  onOpenRoom: () => void;
  onTitle: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = useId();
  const lastMsgRef = useRef('');
  const copyTimerRef = useRef<number | null>(null);

  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const [copyLiveMsg, setCopyLiveMsg] = useState('');
  const [downloading, setDownloading] = useState(false);

  const meta = getOutcomeMeta(state);
  const shortfall = Math.max(0, state.roundTarget - state.roundScore);
  const isNewBestRound = state.round >= bestStats.bestRound && bestStats.bestRound > 0;
  const canNativeShare = typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    return () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const announceCopy = (ok: boolean, label?: string) => {
    if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    setCopyState(ok ? 'copied' : 'failed');
    let msg = ok ? (label ?? 'Copied') : 'Copy failed';
    if (msg === lastMsgRef.current) msg += '\u00A0';
    lastMsgRef.current = msg;
    setCopyLiveMsg('');
    requestAnimationFrame(() => setCopyLiveMsg(msg));
    copyTimerRef.current = window.setTimeout(() => {
      setCopyState('idle');
      setCopyLiveMsg('');
    }, 2200);
  };

  const handleCopySummary = async () => {
    const text = formatMatchSummaryText(state);
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {
      try {
        ok = copyTextFallback(text);
      } catch {
        ok = false;
      }
    }
    if (ok) sound.chipClink(0, 1.15);
    announceCopy(ok, 'Summary copied');
  };

  const handleDownloadPng = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const blob = await renderMatchSummaryPng(state, bestStats);
      if (!blob) {
        announceCopy(false, 'Export failed');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `solatro-${state.config.roomCode.toLowerCase()}-summary.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      sound.chipClink(0, 1.08);
      announceCopy(true, 'PNG saved');
    } finally {
      setDownloading(false);
    }
  };

  const handleNativeShare = async () => {
    if (!canNativeShare) return;
    const text = formatMatchSummaryText(state);
    try {
      const blob = await renderMatchSummaryPng(state, bestStats);
      if (blob && typeof File !== 'undefined') {
        const file = new File([blob], `solatro-${state.config.roomCode.toLowerCase()}.png`, {
          type: 'image/png',
        });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({ title: `Solatro — ${meta.title}`, text, files: [file] });
          return;
        }
      }
      await navigator.share({ title: `Solatro — ${meta.title}`, text });
    } catch {
      // User dismissed native share sheet — no error needed
    }
  };

  const maxHistoryScore = Math.max(
    1,
    ...state.roundHistory.map((r) => Math.max(r.player1Score, r.player2Score ?? 0, r.target))
  );

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      className="solatro-dialog max-w-[30rem]"
      data-testid="match-summary-card"
      onCancel={(e) => e.preventDefault()}
      {...({ closedby: 'none' } as Record<string, string>)}
    >
      <div className="w-full rounded-[18px] bg-[#152036] border border-[#E6B84C]/35 shadow-[0_28px_70px_-12px_rgba(0,0,0,0.88)] overflow-hidden">
        {/* Collectible Summary Header */}
        <div className="relative px-6 pt-6 pb-5 bg-gradient-to-b from-[#1B2A48] to-[#152036] border-b border-[#24334F] text-center">
          <div className="flex flex-wrap items-center justify-center gap-1.5 mb-3">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#0E1626] border border-[#2C3F63] text-[#F2D27E]">
              {state.config.sevenRoundMatch ? (
                <>
                  <Trophy className="w-3 h-3 text-[#E6B84C]" aria-hidden="true" />
                  <span>7-Round Match</span>
                </>
              ) : (
                <span>Endless Run</span>
              )}
            </span>
            {state.config.singleDeckDuel && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#0E1626] border border-[#2C3F63] text-[#DCE4F0]">
                <Swords className="w-3 h-3 text-[#E6B84C]" aria-hidden="true" />
                <span>2P Single-Deck</span>
              </span>
            )}
            <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-[#0E1626] border border-[#24334F] text-[#9FB0CB]">
              {state.config.roomCode}
            </span>
          </div>

          <p
            className="text-[11px] font-bold tracking-[0.14em] uppercase"
            style={{ color: meta.accent }}
          >
            {meta.kicker}
          </p>
          <h1
            id={titleId}
            className="text-[30px] font-extrabold text-[#FBF8F1] mt-1 tracking-tight leading-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {meta.title}
          </h1>

          {!state.players && state.outcome !== 'victory' && (
            <p className="text-[13px] text-[#9FB0CB] mt-1 tabular-nums">
              Scored <span className="text-[#F1EDE4] font-semibold">{state.roundScore}</span> of{' '}
              <span className="text-[#F1EDE4] font-semibold">{state.roundTarget}</span>{' '}
              ({shortfall} short)
            </p>
          )}
          {!state.players && state.outcome === 'victory' && (
            <p className="text-[13px] text-[#F2D27E] mt-1 tabular-nums">
              Cleared all {state.maxRounds ?? 7} rounds · {state.config.roomName}
            </p>
          )}
          {state.players && (
            <p className="text-[12px] text-[#9FB0CB] mt-1">
              {state.config.roomName} · Shared 54-card deck
            </p>
          )}
        </div>

        <div className="px-6 py-5">
          {/* Scoreboard: Head-to-Head Duel vs Solo 3-Stat Row */}
          {state.players ? (
            <div className="grid grid-cols-2 gap-3">
              {state.players.map((player, idx) => {
                const isWinner =
                  (idx === 0 && state.outcome === 'duel_win') ||
                  (idx === 1 && state.outcome === 'duel_loss');
                return (
                  <div
                    key={player.name}
                    className={`rounded-[12px] px-4 py-3.5 border text-left ${
                      isWinner
                        ? 'bg-[#1D2B46] border-[#E6B84C]/65'
                        : 'bg-[#101829] border-[#24334F]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[12px] font-semibold text-[#9FB0CB] truncate">
                        {player.name}
                      </span>
                      {isWinner && (
                        <Crown className="w-3.5 h-3.5 text-[#E6B84C] shrink-0" aria-hidden="true" />
                      )}
                    </div>
                    <div
                      className={`text-[28px] font-extrabold tabular-nums leading-tight mt-1 ${
                        isWinner ? 'text-[#E6B84C]' : 'text-[#FBF8F1]'
                      }`}
                      style={{ fontFamily: 'var(--font-display)' }}
                    >
                      {player.totalScore}
                    </div>
                    <div className="text-[11px] text-[#7D90B0] mt-0.5 tabular-nums">
                      {player.roundsCleared} cleared · {player.sabotagesSent} sab
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-3 gap-2.5 text-center">
              <div className="rounded-[10px] bg-[#101829] border border-[#24334F] px-2.5 py-3">
                <div className="text-[11px] text-[#8FA2C1] font-medium">Round</div>
                <div
                  className="text-[22px] font-bold text-[#FBF8F1] tabular-nums leading-tight mt-1"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {state.round}
                  {state.maxRounds ? (
                    <span className="text-[13px] text-[#8FA2C1]">/{state.maxRounds}</span>
                  ) : null}
                </div>
                <div className="text-[10px] text-[#7D90B0] mt-0.5 tabular-nums">
                  {isNewBestRound ? 'New best' : `Best ${bestStats.bestRound}`}
                </div>
              </div>

              <div className="rounded-[10px] bg-[#101829] border border-[#24334F] px-2.5 py-3">
                <div className="text-[11px] text-[#8FA2C1] font-medium">Total Score</div>
                <div
                  className="text-[22px] font-bold text-[#E6B84C] tabular-nums leading-tight mt-1"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {state.totalScore}
                </div>
                <div className="text-[10px] text-[#7D90B0] mt-0.5 tabular-nums">
                  Best {bestStats.bestTotalScore}
                </div>
              </div>

              <div className="rounded-[10px] bg-[#101829] border border-[#24334F] px-2.5 py-3">
                <div className="text-[11px] text-[#8FA2C1] font-medium">Best Hand</div>
                <div
                  className="text-[19px] font-bold text-[#FBF8F1] tabular-nums leading-tight mt-1.5"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {state.bestHandPlayed ? state.bestHandPlayed.points : 0}
                </div>
                <div className="text-[10px] text-[#7D90B0] mt-0.5 truncate">
                  {state.bestHandPlayed ? state.bestHandPlayed.label : '—'}
                </div>
              </div>
            </div>
          )}

          {/* Round-by-Round Sparkbar */}
          {state.roundHistory.length > 0 && (
            <div className="mt-4 px-3.5 py-3 rounded-[10px] bg-[#101829] border border-[#24334F]">
              <div className="flex items-center justify-between text-[11px] text-[#8FA2C1] mb-2">
                <span className="font-semibold tracking-wide uppercase">Round Breakdown</span>
                <span className="tabular-nums">
                  {state.handsPlayedTotal} hands · {state.jokersBankedTotal} jokers
                </span>
              </div>
              <div className="flex items-end gap-1.5 h-10" aria-label="Round scores chart">
                {state.roundHistory.slice(-7).map((entry) => {
                  const p1Pct = Math.max(14, Math.round((entry.player1Score / maxHistoryScore) * 100));
                  const p2Pct =
                    typeof entry.player2Score === 'number'
                      ? Math.max(14, Math.round((entry.player2Score / maxHistoryScore) * 100))
                      : null;
                  return (
                    <div key={entry.round} className="flex-1 flex flex-col items-center gap-1">
                      <div className="w-full h-7 flex items-end justify-center gap-0.5">
                        <div
                          className={`flex-1 rounded-t-[3px] ${
                            entry.cleared ? 'bg-[#E6B84C]' : 'bg-[#C85A53]'
                          }`}
                          style={{ height: `${p1Pct}%` }}
                          title={`Round ${entry.round}: ${entry.player1Score}`}
                        />
                        {p2Pct !== null && (
                          <div
                            className="flex-1 rounded-t-[3px] bg-[#6F93C9]"
                            style={{ height: `${p2Pct}%` }}
                            title={`Round ${entry.round} Opponent: ${entry.player2Score}`}
                          />
                        )}
                      </div>
                      <span className="text-[10px] font-mono text-[#7D90B0] leading-none">
                        R{entry.round}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Shareable Summary Controls */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2 relative">
            <button
              type="button"
              onClick={handleCopySummary}
              data-testid="copy-summary-btn"
              className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-[9px] bg-[#1D2B46] border border-[#32466B] text-[#F1EDE4] text-[13px] font-semibold hover:bg-[#253759] hover:border-[#E6B84C]/55 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copyState === 'copied' ? (
                <Check className="w-3.5 h-3.5 text-[#5BD68A]" aria-hidden="true" />
              ) : (
                <Copy className="w-3.5 h-3.5 text-[#E6B84C]" aria-hidden="true" />
              )}
              <span>{copyState === 'copied' ? 'Copied!' : 'Copy Summary'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPng}
              data-testid="download-summary-btn"
              className="flex-1 min-w-[130px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 rounded-[9px] bg-[#101829] border border-[#32466B] text-[#DCE4F0] text-[13px] font-semibold hover:bg-[#192640] hover:border-[#E6B84C]/55 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-[#E6B84C]" aria-hidden="true" />
              <span>{downloading ? 'Saving…' : 'Save Card PNG'}</span>
            </button>

            {canNativeShare && (
              <button
                type="button"
                onClick={handleNativeShare}
                aria-label="Share match summary"
                className="w-10 h-10 rounded-[9px] inline-flex items-center justify-center bg-[#101829] border border-[#32466B] text-[#E6B84C] hover:bg-[#192640] transition-colors cursor-pointer shrink-0"
              >
                <Share2 className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            {/* Separate live region outside buttons for screen readers */}
            <span
              role="status"
              className={`sr-only`}
            >
              {copyLiveMsg}
            </span>
          </div>

          {/* Primary Play Actions */}
          <div className="mt-5 flex flex-col gap-2">
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="w-full py-3 rounded-[10px] bg-[#E6B84C] text-[#0B1221] font-bold text-[15px] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] active:translate-y-[1px] transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBF8F1]"
            >
              Play Again
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onOpenRoom}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-[10px] bg-[#101829] border border-[#24334F] text-[#F2D27E] font-medium text-[13px] hover:bg-[#1B2843] transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Room Setup</span>
              </button>
              <button
                type="button"
                onClick={onTitle}
                className="inline-flex items-center justify-center gap-1.5 py-2.5 rounded-[10px] text-[#9FB0CB] font-medium text-[13px] hover:text-[#FBF8F1] hover:bg-[#1B2843] transition-colors cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                <span>Title Screen</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
}
