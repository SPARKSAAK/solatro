import React, { useState } from 'react';
import { Bot, Check, Copy, Crown, Download, LogOut, RotateCcw, Trophy } from 'lucide-react';
import { formatShowdownSummaryText, renderShowdownSummaryPng } from '../game/shareCard';
import { computeFinalStandings } from '../game/showdownRules';
import { ShowdownPlayer, ShowdownRoom } from '../game/showdownTypes';

interface ShowdownGameOverProps {
  room: ShowdownRoom;
  players: ShowdownPlayer[];
  myPlayerId: string;
  onRematch: () => void;
  onLeave: () => void;
}

export function ShowdownGameOver({
  room,
  players,
  myPlayerId,
  onRematch,
  onLeave,
}: ShowdownGameOverProps) {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const standings = computeFinalStandings(players);
  const winner = standings[0];
  const me = players.find((p) => p.id === myPlayerId);
  const iWon = winner?.id === myPlayerId;
  const formatLabel =
    typeof room.settings.maxRounds === 'number' && room.settings.maxRounds > 0
      ? `${room.settings.maxRounds}-ROUND MATCH`
      : 'LAST STANDING';

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(formatShowdownSummaryText(room, players));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDownloadCard = async () => {
    setDownloading(true);
    try {
      const blob = await renderShowdownSummaryPng(room, players);
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `solatro-showdown-${room.code.toLowerCase()}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <main className="min-h-screen w-full solatro-table-surface solatro-felt-grain flex flex-col items-center justify-center px-4 py-4">
      <div className="w-full max-w-3xl rounded-[18px] bg-[#152036] border border-[#E6B84C]/50 p-5 sm:p-6 shadow-[0_24px_60px_-14px_rgba(0,0,0,0.8)] animate-modal-rise">
        <div className="text-center pb-4 border-b border-[#24334F]">
          <div className="inline-flex items-center justify-center w-11 h-11 rounded-full bg-[#E6B84C]/18 border border-[#E6B84C]/60 mb-2">
            <Trophy className="w-5 h-5 text-[#E6B84C]" aria-hidden="true" />
          </div>
          <p className="text-[11px] font-semibold tracking-[0.16em] text-[#E6B84C]">
            {formatLabel} · ROUND {room.round}
          </p>
          <h1
            className="text-[28px] sm:text-[34px] font-extrabold text-[#FBF8F1] leading-tight mt-0.5"
            style={{ fontFamily: 'var(--font-display)' }}
            data-testid="showdown-winner-heading"
          >
            {iWon ? 'Victory!' : `${winner?.displayName ?? 'Champion'} Wins!`}
          </h1>
          <p className="text-[12px] text-[#9FB0CB] mt-0.5">
            Room <span className="font-mono font-bold text-[#DCE4F0]">{room.code}</span> final standings
          </p>
        </div>

        {/* Standings Table */}
        <div className="mt-4 space-y-2">
          {standings.map((p, idx) => {
            const isFirst = idx === 0;
            const isMe = p.id === myPlayerId;
            return (
              <div
                key={p.id}
                data-testid={`standing-row-${idx}`}
                className={`px-4 py-3 rounded-[11px] border flex flex-wrap items-center justify-between gap-3 ${
                  isFirst
                    ? 'bg-[#222418] border-[#E6B84C]/70'
                    : isMe
                      ? 'bg-[#16233B] border-[#4B70AD]/60'
                      : 'bg-[#101829] border-[#24334F]'
                }`}
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`w-8 h-8 rounded-full flex items-center justify-center font-mono font-extrabold text-[14px] ${
                      isFirst
                        ? 'bg-[#E6B84C] text-[#0B1221]'
                        : 'bg-[#1A2640] text-[#9FB0CB]'
                    }`}
                  >
                    {idx + 1}
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      {isFirst && <Crown className="w-4 h-4 text-[#E6B84C]" aria-hidden="true" />}
                      {p.isBot && <Bot className="w-3.5 h-3.5 text-[#9FC0F5]" aria-hidden="true" />}
                      <span className="text-[15px] font-bold text-[#FBF8F1]">
                        {p.displayName}
                      </span>
                      {isMe && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E6B84C]/20 text-[#F2D27E]">
                          YOU
                        </span>
                      )}
                    </div>
                    <div className="text-[12px] text-[#8FA2C1] mt-0.5 tabular-nums">
                      {p.status === 'active'
                        ? room.settings.maxRounds
                          ? `Finished Round ${room.round}`
                          : 'Last Player Standing'
                        : `Eliminated Round ${p.eliminatedRound ?? room.round}`}
                      <span className="mx-1.5 text-[#46597A]">·</span>
                      Best: {p.bestHandLabel ? `${p.bestHandLabel} (${p.bestHandPoints})` : '—'}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-5 tabular-nums">
                  <div className="text-right">
                    <div className="text-[10px] text-[#8FA2C1] uppercase tracking-wider">Sabotages</div>
                    <div className="font-mono text-[13px] text-[#DCE4F0]">
                      {p.sabotagesSentTotal} sent / {p.sabotagesReceivedTotal} hit
                    </div>
                  </div>
                  <div className="text-right min-w-[68px]">
                    <div className="text-[10px] text-[#8FA2C1] uppercase tracking-wider">Total</div>
                    <div className="font-mono text-[20px] font-extrabold text-[#E6B84C] leading-none mt-0.5">
                      {p.totalScore}
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Shareable Summary Actions */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
          <button
            type="button"
            onClick={handleCopySummary}
            data-testid="showdown-copy-summary-btn"
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-[9px] bg-[#101829] border border-[#2C3F63] text-[13px] font-medium text-[#DCE4F0] hover:border-[#E6B84C]/65 transition-colors cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-4 h-4 text-[#5FC489]" aria-hidden="true" />
                <span className="text-[#5FC489]">Copied Results</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>Copy Summary</span>
              </>
            )}
          </button>

          <button
            type="button"
            disabled={downloading}
            onClick={handleDownloadCard}
            data-testid="showdown-download-card-btn"
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-[9px] bg-[#101829] border border-[#2C3F63] text-[13px] font-medium text-[#DCE4F0] hover:border-[#E6B84C]/65 transition-colors cursor-pointer disabled:opacity-60"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>{downloading ? 'Rendering…' : 'Save Summary Card'}</span>
          </button>
        </div>

        <div className="mt-4 pt-4 border-t border-[#24334F] flex flex-col sm:flex-row items-center justify-between gap-3">
          <button
            type="button"
            onClick={onLeave}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[10px] bg-[#101829] border border-[#2A3B5B] text-[14px] font-medium text-[#9FB0CB] hover:text-[#FBF8F1] cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Back to Title</span>
          </button>

          {me?.isHost ? (
            <button
              type="button"
              onClick={onRematch}
              data-testid="showdown-rematch-btn"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-[10px] bg-[#E6B84C] text-[#0B1221] font-bold text-[15px] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" aria-hidden="true" />
              <span>Rematch (Back to Lobby)</span>
            </button>
          ) : (
            <span className="text-[13px] text-[#9FB0CB]">
              Waiting for host to start rematch…
            </span>
          )}
        </div>
      </div>
    </main>
  );
}
