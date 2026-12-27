import React, { useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Link2,
  LogOut,
  Play,
  Plus,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import {
  BotDifficulty,
  MAX_SHOWDOWN_PLAYERS,
  MIN_SHOWDOWN_PLAYERS,
  ShowdownBackendMode,
  ShowdownPlayer,
  ShowdownRoom,
} from '../game/showdownTypes';
import { SUPABASE_DASHBOARD_AUTH_URL } from '../lib/supabase';

interface ShowdownLobbyProps {
  mode: ShowdownBackendMode;
  room: ShowdownRoom;
  players: ShowdownPlayer[];
  myPlayerId: string;
  busy: boolean;
  error: string | null;
  onAddBot: (difficulty: BotDifficulty) => void;
  onRemoveBot: (botPlayerId: string) => void;
  onToggleStartingRound: (round: 1 | 3) => void;
  onToggleMaxRounds: (maxRounds: number | null) => void;
  onStartMatch: () => void;
  onLeave: () => void;
}

export function ShowdownLobby({
  mode,
  room,
  players,
  myPlayerId,
  busy,
  error,
  onAddBot,
  onRemoveBot,
  onToggleStartingRound,
  onToggleMaxRounds,
  onStartMatch,
  onLeave,
}: ShowdownLobbyProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('balanced');

  const me = players.find((p) => p.id === myPlayerId);
  const isHost = Boolean(me?.isHost);
  const canStart = isHost && players.length >= MIN_SHOWDOWN_PLAYERS && !busy;
  const openSeats = MAX_SHOWDOWN_PLAYERS - players.length;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const copyInviteLink = async () => {
    try {
      const url = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <main className="min-h-screen w-full solatro-table-surface solatro-felt-grain flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-4xl rounded-[18px] bg-[#152036] border border-[#263756] p-6 sm:p-8 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.75)] animate-modal-rise">
        {/* Header with big 4-letter Room Code */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#24334F]">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-[12px] font-semibold tracking-[0.14em] text-[#E6B84C]">
              <span>LOBBY</span>
              <span className="text-[#46597A]">·</span>
              <span className="text-[#9FB0CB]">
                {mode === 'supabase' ? 'LIVE SUPABASE ROOM' : 'LOCAL BOT MATCH'}
              </span>
            </div>
            <h1
              className="text-[28px] sm:text-[34px] font-extrabold text-[#FBF8F1] leading-tight mt-1 tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Showdown Table
            </h1>
            <p className="text-[13px] text-[#9FB0CB] mt-1 tabular-nums">
              {players.length}/{MAX_SHOWDOWN_PLAYERS} players seated · Need 2–4 to start
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-auto">
            <div className="flex items-center gap-3 px-4 py-2.5 rounded-[12px] bg-[#0E1626] border border-[#E6B84C]/50">
              <div>
                <div className="text-[10px] font-semibold tracking-[0.14em] text-[#9FB0CB]">
                  ROOM CODE
                </div>
                <div
                  className="font-mono text-[28px] font-extrabold tracking-[0.22em] text-[#E6B84C] leading-none mt-1"
                  data-testid="lobby-room-code"
                >
                  {room.code}
                </div>
              </div>
              <button
                type="button"
                onClick={copyCode}
                aria-label="Copy room code"
                title="Copy code"
                className="w-9 h-9 rounded-[8px] bg-[#18253F] border border-[#2C3F63] flex items-center justify-center text-[#DCE4F0] hover:border-[#E6B84C] cursor-pointer"
              >
                {copiedCode ? <Check className="w-4 h-4 text-[#5FC489]" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>

            {mode === 'supabase' && (
              <button
                type="button"
                onClick={copyInviteLink}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[10px] bg-[#101829] border border-[#2C3F63] text-[13px] font-medium text-[#DCE4F0] hover:border-[#E6B84C]/60 cursor-pointer"
              >
                {copiedLink ? <Check className="w-4 h-4 text-[#5FC489]" /> : <Link2 className="w-4 h-4" />}
                <span>{copiedLink ? 'Copied' : 'Invite Link'}</span>
              </button>
            )}
          </div>
        </div>

        {/* 4 Player Seats */}
        <div className="grid sm:grid-cols-2 gap-3.5 mt-6">
          {[0, 1, 2, 3].map((seatIdx) => {
            const seatPlayer = players.find((p) => p.seatIndex === seatIdx);
            const isSelf = seatPlayer?.id === myPlayerId;

            if (!seatPlayer) {
              return (
                <div
                  key={`empty-${seatIdx}`}
                  className="p-4 rounded-[12px] border border-dashed border-[#2A3B5B] bg-[#0F1728]/70 flex items-center justify-between gap-3 min-h-[82px]"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-[#152036] border border-[#263756] flex items-center justify-center text-[13px] font-mono text-[#6F82A3]">
                      {seatIdx + 1}
                    </div>
                    <div>
                      <div className="text-[14px] font-medium text-[#7D90B0]">Open Seat</div>
                      <div className="text-[12px] text-[#5B6D8E]">
                        {isHost ? 'Share code or add a CPU bot' : 'Waiting for player…'}
                      </div>
                    </div>
                  </div>
                  {isHost && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => onAddBot(botDifficulty)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] bg-[#1A2742] border border-[#32476E] text-[12px] font-semibold text-[#F2D27E] hover:border-[#E6B84C] cursor-pointer whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Add Bot</span>
                    </button>
                  )}
                </div>
              );
            }

            return (
              <div
                key={seatPlayer.id}
                data-testid={`lobby-seat-${seatIdx}`}
                className={`p-4 rounded-[12px] border flex items-center justify-between gap-3 min-h-[82px] ${
                  isSelf
                    ? 'bg-[#16233B] border-[#E6B84C]/60'
                    : 'bg-[#101829] border-[#263756]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 font-bold text-[14px] ${
                      seatPlayer.isBot
                        ? 'bg-[#20304F] text-[#9FC0F5] border border-[#385385]'
                        : 'bg-[#E6B84C]/20 text-[#E6B84C] border border-[#E6B84C]/50'
                    }`}
                  >
                    {seatPlayer.isBot ? (
                      <Bot className="w-5 h-5" aria-hidden="true" />
                    ) : (
                      seatPlayer.displayName.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[15px] font-bold text-[#FBF8F1] truncate">
                        {seatPlayer.displayName}
                      </span>
                      {seatPlayer.isHost && (
                        <Crown className="w-3.5 h-3.5 text-[#E6B84C] shrink-0" aria-label="Host" />
                      )}
                      {isSelf && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E6B84C]/20 text-[#F2D27E]">
                          YOU
                        </span>
                      )}
                    </div>
                    <div className="text-[12px] text-[#8FA2C1] mt-0.5 capitalize">
                      {seatPlayer.isBot ? `CPU · ${seatPlayer.botDifficulty}` : 'Human guest · Ready'}
                    </div>
                  </div>
                </div>

                {isHost && seatPlayer.isBot && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRemoveBot(seatPlayer.id)}
                    aria-label={`Remove ${seatPlayer.displayName}`}
                    className="w-9 h-9 rounded-[8px] flex items-center justify-center text-[#9FB0CB] hover:text-[#F8D0CC] hover:bg-[#361A1D] transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {/* Host Controls: Bot Difficulty + Starting Round Test Toggle */}
        {isHost && (
          <div className="mt-5 p-4 rounded-[12px] bg-[#0F1728] border border-[#24334F] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-[12px] font-semibold text-[#9FB0CB] flex items-center gap-1.5">
                <Bot className="w-4 h-4 text-[#E6B84C]" aria-hidden="true" />
                Bot Skill
              </span>
              <div className="inline-flex rounded-[7px] bg-[#0B1221] border border-[#24334F] p-0.5">
                {(['relaxed', 'balanced', 'sharp'] as BotDifficulty[]).map((diff) => (
                  <button
                    key={diff}
                    type="button"
                    onClick={() => setBotDifficulty(diff)}
                    className={`px-2.5 py-1 text-[12px] font-medium capitalize rounded-[5px] cursor-pointer ${
                      botDifficulty === diff
                        ? 'bg-[#22324D] text-[#FBF8F1]'
                        : 'text-[#8FA2C1] hover:text-[#DCE4F0]'
                    }`}
                  >
                    {diff}
                  </button>
                ))}
              </div>
              {openSeats > 0 && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onAddBot(botDifficulty)}
                  data-testid="add-bot-btn"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[7px] bg-[#1B2B47] border border-[#324970] text-[12px] font-semibold text-[#DCE4F0] hover:border-[#E6B84C] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Bot</span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[12px] text-[#9FB0CB]">Format:</span>
                <div className="inline-flex rounded-[7px] bg-[#0B1221] border border-[#24334F] p-0.5" role="group" aria-label="Showdown match format">
                  <button
                    type="button"
                    data-testid="format-last-standing-btn"
                    onClick={() => onToggleMaxRounds(null)}
                    className={`px-2.5 py-1 text-[12px] font-semibold rounded-[5px] cursor-pointer ${
                      !room.settings.maxRounds
                        ? 'bg-[#E6B84C] text-[#0B1221]'
                        : 'text-[#8FA2C1] hover:text-[#DCE4F0]'
                    }`}
                  >
                    Last Standing
                  </button>
                  <button
                    type="button"
                    data-testid="format-7round-btn"
                    onClick={() => onToggleMaxRounds(7)}
                    className={`px-2.5 py-1 text-[12px] font-semibold rounded-[5px] cursor-pointer ${
                      room.settings.maxRounds === 7
                        ? 'bg-[#E6B84C] text-[#0B1221]'
                        : 'text-[#8FA2C1] hover:text-[#DCE4F0]'
                    }`}
                  >
                    7-Round
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-[#E6B84C]" aria-hidden="true" />
                <span className="text-[12px] text-[#9FB0CB]">Start at:</span>
                <div className="inline-flex rounded-[7px] bg-[#0B1221] border border-[#24334F] p-0.5">
                  <button
                    type="button"
                    onClick={() => onToggleStartingRound(1)}
                    className={`px-2.5 py-1 text-[12px] font-semibold rounded-[5px] cursor-pointer ${
                      room.settings.startingRound === 1
                        ? 'bg-[#E6B84C] text-[#0B1221]'
                        : 'text-[#8FA2C1] hover:text-[#DCE4F0]'
                    }`}
                  >
                    Round 1
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleStartingRound(3)}
                    className={`px-2.5 py-1 text-[12px] font-semibold rounded-[5px] cursor-pointer ${
                      room.settings.startingRound === 3
                        ? 'bg-[#E6B84C] text-[#0B1221]'
                        : 'text-[#8FA2C1] hover:text-[#DCE4F0]'
                    }`}
                  >
                    Round 3 (Boss)
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {mode === 'local' && (
          <div className="mt-4 px-3.5 py-2.5 rounded-[9px] bg-[#1D2434] border border-[#E6B84C]/35 text-[12px] text-[#E6CFA0] flex flex-wrap items-center justify-between gap-2">
            <span>
              Running local bot match (exact same state machine &amp; rules). To enable multi-device rooms, turn on Anonymous Sign-Ins in Supabase.
            </span>
            <a
              href={SUPABASE_DASHBOARD_AUTH_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-[#F2D27E] underline hover:text-[#FBF8F1] whitespace-nowrap"
            >
              Open Auth Providers
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </div>
        )}

        {error && (
          <div role="alert" className="mt-4 px-3.5 py-2.5 rounded-[9px] bg-[#361A1D] border border-[#C85A53]/70 text-[13px] text-[#F8D0CC]">
            {error}
          </div>
        )}

        {/* Footer Actions */}
        <div className="mt-6 pt-5 border-t border-[#24334F] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <button
            type="button"
            onClick={onLeave}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-[9px] bg-[#101829] border border-[#2A3B5B] text-[13px] font-medium text-[#9FB0CB] hover:text-[#FBF8F1] hover:border-[#3A4F78] cursor-pointer"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>Leave Lobby</span>
          </button>

          {isHost ? (
            <button
              type="button"
              disabled={!canStart}
              onClick={onStartMatch}
              data-testid="start-showdown-btn"
              className={`inline-flex items-center justify-center gap-2 px-8 py-3 rounded-[10px] font-bold text-[15px] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBF8F1] ${
                canStart
                  ? 'bg-[#E6B84C] text-[#0B1221] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] active:translate-y-[1px] cursor-pointer'
                  : 'bg-[#1D2A42] text-[#6E81A1] border border-[#2B3D5E] cursor-not-allowed'
              }`}
            >
              <Play className="w-4 h-4 fill-current" aria-hidden="true" />
              <span>Start Showdown ({players.length}P)</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[9px] bg-[#101829] border border-[#24334F] text-[13px] text-[#9FB0CB]">
              <Users className="w-4 h-4 text-[#E6B84C]" aria-hidden="true" />
              <span>Waiting for host to start the match…</span>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
