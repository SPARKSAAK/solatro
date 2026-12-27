import React from 'react';
import { Bot, Crown, Flame, Skull } from 'lucide-react';
import {
  BOSS_MODIFIER_MAP,
  BossModifierId,
  ShowdownPlayer,
  ShowdownRoom,
} from '../game/showdownTypes';

interface ShowdownBossSelectProps {
  room: ShowdownRoom;
  players: ShowdownPlayer[];
  myPlayerId: string;
  busy: boolean;
  onSelectBoss: (bossId: BossModifierId) => void;
}

export function ShowdownBossSelect({
  room,
  players,
  myPlayerId,
  busy,
  onSelectBoss,
}: ShowdownBossSelectProps) {
  const selector = players.find((p) => p.id === room.bossSelectorPlayerId);
  const canPick = room.bossSelectorPlayerId === myPlayerId && !busy;

  return (
    <main className="min-h-screen w-full solatro-table-surface solatro-felt-grain flex flex-col items-center justify-center px-4 py-8">
      <div className="w-full max-w-4xl rounded-[18px] bg-[#152036] border border-[#C85A53]/55 p-6 sm:p-8 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.8)] animate-modal-rise">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#24334F]">
          <div>
            <div className="inline-flex items-center gap-2 text-[12px] font-semibold tracking-[0.16em] text-[#E07A6B]">
              <Skull className="w-4 h-4" aria-hidden="true" />
              <span>BOSS ROUND {room.round} · SELECT RULE</span>
            </div>
            <h1
              className="text-[28px] sm:text-[34px] font-extrabold text-[#FBF8F1] leading-tight mt-1 tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Choose the House Twist
            </h1>
            <p className="text-[13px] text-[#9FB0CB] mt-1">
              Every 3rd round (3, 6, 9…) introduces a table-wide modifier chosen by the lowest-scoring survivor.
            </p>
          </div>

          <div className="px-4 py-2.5 rounded-[11px] bg-[#101829] border border-[#2C3F63] self-start sm:self-auto shrink-0">
            <div className="text-[10px] font-semibold tracking-[0.12em] text-[#9FB0CB]">
              CHOOSING NOW
            </div>
            <div className="flex items-center gap-2 mt-1 text-[14px] font-bold text-[#FBF8F1]">
              {selector?.isBot ? (
                <Bot className="w-4 h-4 text-[#9FC0F5]" aria-hidden="true" />
              ) : (
                <Crown className="w-4 h-4 text-[#E6B84C]" aria-hidden="true" />
              )}
              <span>{selector ? selector.displayName : 'Player'}</span>
              {canPick && (
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#E6B84C]/25 text-[#F2D27E]">
                  YOUR PICK
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 3 Boss Options */}
        <div className="grid sm:grid-cols-3 gap-4 mt-6">
          {room.bossOptions.map((bossId) => {
            const boss = BOSS_MODIFIER_MAP[bossId];
            if (!boss) return null;

            const severityColor =
              boss.severity === 'wild'
                ? 'text-[#F2D27E] border-[#E6B84C]/45 bg-[#2A2416]'
                : boss.severity === 'harsh'
                  ? 'text-[#F29C90] border-[#C85A53]/45 bg-[#2E1A1E]'
                  : 'text-[#9FC0F5] border-[#4B70AD]/45 bg-[#15223B]';

            return (
              <button
                key={boss.id}
                type="button"
                disabled={!canPick}
                onClick={() => onSelectBoss(boss.id)}
                data-testid={`boss-option-${boss.id}`}
                className={`text-left p-5 rounded-[14px] border flex flex-col justify-between gap-4 transition-all ${
                  canPick
                    ? 'bg-[#101829] border-[#304469] hover:border-[#E6B84C] hover:-translate-y-1 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C]'
                    : 'bg-[#0E1626] border-[#22324D] opacity-80 cursor-not-allowed'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider border ${severityColor}`}>
                      <Flame className="w-3 h-3" aria-hidden="true" />
                      {boss.severity}
                    </span>
                  </div>

                  <h2
                    className="text-[19px] font-extrabold text-[#FBF8F1] mt-3 leading-tight"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {boss.name}
                  </h2>

                  <p className="text-[13px] text-[#B7C6DD] mt-2 leading-relaxed">
                    {boss.tagline}
                  </p>
                </div>

                <div className="pt-3 border-t border-[#22324D] flex items-center justify-between">
                  <span className="font-mono text-[12px] font-bold text-[#E6B84C]">
                    {boss.effectLabel}
                  </span>
                  {canPick && (
                    <span className="text-[12px] font-semibold text-[#FBF8F1]">
                      Select →
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {!canPick && (
          <div
            role="status"
            aria-live="polite"
            className="mt-6 text-center text-[13px] text-[#9FB0CB]"
          >
            {selector?.isBot
              ? `${selector.displayName} is choosing the Boss modifier…`
              : `Waiting for ${selector?.displayName ?? 'selector'} to choose the Boss modifier…`}
          </div>
        )}
      </div>
    </main>
  );
}
