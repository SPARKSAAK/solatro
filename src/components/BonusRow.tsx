import React from 'react';
import { Coins, Layers, Plus, RefreshCw, Shield, Zap } from 'lucide-react';
import { GameState, SHOP_ITEMS, ShopItemId } from '../game/types';

function ItemIcon({ id, active }: { id: ShopItemId; active?: boolean }) {
  const cls = `w-3.5 h-3.5 shrink-0 ${active ? 'text-[#0B1221]' : 'text-[#E6B84C]'}`;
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

export function BonusRow({
  state,
  disabled = false,
  onActivate,
  onToggleDoubleScore,
}: {
  state: GameState;
  disabled?: boolean;
  onActivate: (itemId: ShopItemId) => void;
  onToggleDoubleScore: () => void;
}) {
  const isActiveThisRound = (id: ShopItemId): boolean => {
    if (id === 'extra_card') return state.extraCardActive;
    if (id === 'extra_discard') return state.extraDiscardActive;
    if (id === 'extra_hand') return state.extraHandActive;
    return false;
  };

  const visibleItems = SHOP_ITEMS.filter(
    (item) => state.inventory[item.id] || isActiveThisRound(item.id)
  );

  return (
    <section
      aria-label="Active and held bonuses"
      data-testid="bonus-row"
      className="w-full flex flex-wrap items-center justify-between gap-2 sm:gap-3 px-3.5 py-2 sm:px-4 rounded-[12px] bg-[#152036]/90 border border-[#24334F]"
    >
      <div className="flex items-center gap-2 shrink-0">
        <span className="text-[12px] font-semibold tracking-[0.06em] text-[#9FB0CB]">
          Bonuses
        </span>
      </div>

      {visibleItems.length === 0 ? (
        <span className="text-[12px] text-[#7D90B0]">
          None held · Buy in Bonus Shoppe between rounds
        </span>
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          {visibleItems.map((item) => {
            const owned = state.inventory[item.id];
            const activeRound = isActiveThisRound(item.id);
            const isDoubleArmed = item.id === 'double_score' && owned && state.doubleScoreArmed;

            // Passive held Shield
            if (item.id === 'shield') {
              return (
                <div
                  key={item.id}
                  data-testid="bonus-item-shield"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] bg-[#101829] border border-[#E6B84C]/35 text-[12px] text-[#E9DFC6] whitespace-nowrap"
                >
                  <ItemIcon id="shield" />
                  <span className="font-semibold">Shield</span>
                  <span className="text-[#9FB0CB]">· Protected</span>
                </div>
              );
            }

            // Already activated one-round boost (no longer owned)
            if (activeRound && !owned) {
              return (
                <div
                  key={item.id}
                  data-testid={`bonus-active-${item.id}`}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[8px] bg-[#1A2A46] border border-[#E6B84C]/45 text-[12px] text-[#F2D27E] whitespace-nowrap"
                >
                  <ItemIcon id={item.id} />
                  <span className="font-semibold">{item.name}</span>
                  <span className="text-[#C7D3E6]">· Active</span>
                </div>
              );
            }

            // Toggleable Double Score
            if (item.id === 'double_score') {
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  aria-pressed={isDoubleArmed}
                  data-testid="bonus-btn-double_score"
                  onClick={onToggleDoubleScore}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[12px] font-semibold border transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C] ${
                    isDoubleArmed
                      ? 'bg-[#E6B84C] border-[#F0C764] text-[#0B1221] shadow-[0_2px_0_#B88A26] cursor-pointer'
                      : 'bg-[#101829] border-[#384F78] text-[#F1EDE4] hover:border-[#E6B84C]/70 hover:bg-[#192640] cursor-pointer'
                  } ${disabled ? 'opacity-55 cursor-not-allowed' : ''}`}
                >
                  <ItemIcon id="double_score" active={isDoubleArmed} />
                  <span>{isDoubleArmed ? '2× Armed' : 'Double Score'}</span>
                  <span className={isDoubleArmed ? 'text-[#0B1221]/75 font-medium' : 'text-[#9FB0CB] font-normal'}>
                    {isDoubleArmed ? '· On' : '· Arm 2×'}
                  </span>
                </button>
              );
            }

            // One-click consumable (Extra Card, Extra Discard, Extra Hand, Pocket Points)
            const actionHint =
              item.id === 'pocket_points' ? 'Use +25' : 'Use';

            return (
              <button
                key={item.id}
                type="button"
                disabled={disabled}
                data-testid={`bonus-btn-${item.id}`}
                onClick={() => onActivate(item.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[12px] font-semibold bg-[#101829] border border-[#384F78] text-[#F1EDE4] hover:border-[#E6B84C]/70 hover:bg-[#192640] active:translate-y-[1px] transition-all whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E6B84C] ${
                  disabled ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <ItemIcon id={item.id} />
                <span>{item.name}</span>
                <span className="text-[#E6B84C] font-medium">· {actionHint}</span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
