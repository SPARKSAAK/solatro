import React from 'react';
import {
  ArrowRight,
  Coins,
  Layers,
  Plus,
  RefreshCw,
  Shield,
  Sparkles,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { canPurchaseShopItem, getRoundTarget } from '../game/engine';
import { GameState, SHOP_ITEMS, ShopItemId } from '../game/types';

function ShopItemIcon({ id }: { id: ShopItemId }) {
  const cls = 'w-5 h-5 text-[#E6B84C]';
  switch (id) {
    case 'extra_card':
      return <Plus className={cls} aria-hidden="true" />;
    case 'extra_discard':
      return <RefreshCw className={cls} aria-hidden="true" />;
    case 'pocket_points':
      return <Coins className={cls} aria-hidden="true" />;
    case 'extra_hand':
      return <Layers className={cls} aria-hidden="true" />;
    case 'double_score':
      return <Zap className={cls} aria-hidden="true" />;
    case 'shield':
      return <Shield className={cls} aria-hidden="true" />;
  }
}

export function ShopView({
  state,
  muted,
  onToggleMute,
  onPurchase,
  onContinue,
}: {
  state: GameState;
  muted: boolean;
  onToggleMute: () => void;
  onPurchase: (itemId: ShopItemId) => void;
  onContinue: () => void;
}) {
  const nextRound = state.round + 1;
  const nextTarget = getRoundTarget(nextRound);
  const ownedCount = Object.values(state.inventory).filter(Boolean).length;

  return (
    <main className="min-h-screen w-full solatro-table-surface solatro-felt-grain flex flex-col items-center justify-center px-4 py-8 sm:px-6 sm:py-10">
      <div className="w-full max-w-4xl rounded-[18px] bg-[#152036] border border-[#263756] p-6 sm:p-8 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.75)] animate-modal-rise">
        {/* Top Summary Row */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[#24334F]">
          <div>
            <p className="text-[12px] font-semibold tracking-[0.14em] text-[#E6B84C]">
              {state.shieldSavedThisRound
                ? `SHIELD SAVED ROUND ${state.round}`
                : `ROUND ${state.round}${state.maxRounds ? ` OF ${state.maxRounds}` : ''} CLEARED`}
            </p>
            <h1
              className="text-[28px] sm:text-[34px] font-extrabold text-[#FBF8F1] leading-tight mt-1 tracking-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Bonus Shoppe
            </h1>
            <p className="text-[13px] text-[#9FB0CB] mt-1 tabular-nums">
              Scored {state.roundScore} against target {state.roundTarget}
              <span aria-hidden="true" className="mx-2 text-[#46597A]">·</span>
              Max 1 owned per item · Unspent points expire next round
            </p>
          </div>

          <div className="flex items-center gap-3 self-start sm:self-auto shrink-0">
            <button
              type="button"
              onClick={onToggleMute}
              aria-pressed={muted}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={muted ? 'Unmute sound' : 'Mute sound'}
              className="w-10 h-10 rounded-[10px] flex items-center justify-center bg-[#101829] border border-[#24334F] text-[#B7C6DD] hover:text-[#FBF8F1] hover:border-[#3A4F78] transition-colors cursor-pointer"
            >
              {muted ? <VolumeX className="w-4 h-4" aria-hidden="true" /> : <Volume2 className="w-4 h-4" aria-hidden="true" />}
            </button>

            <div className="flex items-center gap-3 px-4 py-3 rounded-[12px] bg-[#101829] border border-[#E6B84C]/35">
              <Sparkles className="w-5 h-5 text-[#E6B84C]" aria-hidden="true" />
              <div>
                <div className="text-[11px] text-[#9FB0CB] font-medium leading-none">
                  Excess Points
                </div>
                <div
                  className="text-[26px] font-extrabold text-[#E6B84C] leading-none mt-1 tabular-nums"
                  style={{ fontFamily: 'var(--font-display)' }}
                  data-testid="excess-points"
                >
                  {state.excessPoints}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 6 Shop Items */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5 mt-6">
          {SHOP_ITEMS.map((item) => {
            const owned = state.inventory[item.id];
            const affordable = canPurchaseShopItem(state, item.id);

            return (
              <div
                key={item.id}
                className={`flex flex-col justify-between p-4 rounded-[12px] border transition-colors ${
                  owned
                    ? 'bg-[#121D33] border-[#E6B84C]/40'
                    : affordable
                      ? 'bg-[#101829] border-[#2C3F63] hover:border-[#E6B84C]/60'
                      : 'bg-[#0E1626] border-[#1F2D46] opacity-75'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="w-9 h-9 rounded-[8px] bg-[#18253F] border border-[#283B5E] flex items-center justify-center shrink-0">
                      <ShopItemIcon id={item.id} />
                    </div>
                    <span className="font-mono font-bold text-[17px] text-[#E6B84C] tabular-nums">
                      {item.cost}
                    </span>
                  </div>

                  <h2
                    className="text-[16px] font-bold text-[#FBF8F1] mt-3"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {item.name}
                  </h2>
                  <p className="text-[13px] text-[#9FB0CB] mt-1 leading-snug">
                    {item.description}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-[#1F2D46] flex items-center justify-between gap-2">
                  <span
                    className={`text-[12px] tabular-nums ${
                      owned ? 'text-[#E6B84C] font-medium' : 'text-[#8FA2C1]'
                    }`}
                  >
                    {owned ? 'Owned · Held in bag' : item.effectLabel}
                  </span>

                  <button
                    type="button"
                    onClick={() => onPurchase(item.id)}
                    disabled={!affordable}
                    data-shop-buy={item.id}
                    aria-label={
                      owned
                        ? `${item.name} already owned`
                        : `Buy ${item.name} for ${item.cost} points`
                    }
                    className={`px-3.5 py-1.5 rounded-[7px] text-[13px] font-semibold transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C] ${
                      affordable
                        ? 'bg-[#E6B84C] text-[#0B1221] hover:bg-[#F0C764] cursor-pointer active:translate-y-[1px]'
                        : owned
                          ? 'bg-[#1D2B46] text-[#E6B84C] border border-[#E6B84C]/35 cursor-not-allowed'
                          : 'bg-[#1A2640] text-[#6D80A1] cursor-not-allowed'
                    }`}
                  >
                    {owned ? 'Owned' : 'Buy'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer Action */}
        <div className="mt-7 pt-5 border-t border-[#24334F] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-[#9FB0CB] tabular-nums">
            <span>Next: Round {nextRound}</span>
            <span aria-hidden="true" className="text-[#46597A]">·</span>
            <span>Target {nextTarget}</span>
            {ownedCount > 0 && (
              <>
                <span aria-hidden="true" className="text-[#46597A]">·</span>
                <span className="text-[#DCE4F0]">
                  {ownedCount} bonus{ownedCount > 1 ? 'es' : ''} held
                </span>
              </>
            )}
            {state.bankedJoker && (
              <>
                <span aria-hidden="true" className="text-[#46597A]">·</span>
                <span className="text-[#E6B84C]">Joker carried over</span>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={onContinue}
            data-testid="next-round-btn"
            className="inline-flex items-center justify-center gap-2 px-7 py-3 rounded-[10px] bg-[#E6B84C] text-[#0B1221] font-bold text-[15px] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] active:translate-y-[1px] transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FBF8F1]"
          >
            <span>Start Round {nextRound}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </div>
    </main>
  );
}
