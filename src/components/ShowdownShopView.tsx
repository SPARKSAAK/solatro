import React, { useState } from 'react';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  Coins,
  Layers,
  Lock,
  Plus,
  RefreshCw,
  Shield,
  SkipForward,
  Sparkles,
  Target,
  Zap,
} from 'lucide-react';
import { getSabotageTargetEligibility, isBossRound } from '../game/showdownRules';
import {
  SABOTAGE_TOKENS,
  SabotagePickToken,
  SabotageTokenId,
  ShowdownPlayer,
  ShowdownRoom,
} from '../game/showdownTypes';
import { getRoundTarget } from '../game/engine';
import { SHOP_ITEMS, ShopItemId } from '../game/types';

function ShopItemIcon({ id }: { id: ShopItemId }) {
  const cls = 'w-4 h-4 text-[#E6B84C]';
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

interface ShowdownShopViewProps {
  room: ShowdownRoom;
  players: ShowdownPlayer[];
  myPlayerId: string;
  busy: boolean;
  error: string | null;
  onDraftSabotage: (tokenId: SabotagePickToken, targetPlayerId: string | null) => void;
  onPurchaseItem: (itemId: ShopItemId) => void;
  onToggleReady: () => void;
}

export function ShowdownShopView({
  room,
  players,
  myPlayerId,
  busy,
  error,
  onDraftSabotage,
  onPurchaseItem,
  onToggleReady,
}: ShowdownShopViewProps) {
  const [selectedToken, setSelectedToken] = useState<SabotageTokenId>('shrink_hand');
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null);

  const me = players.find((p) => p.id === myPlayerId);
  const currentDraftPlayerId = !room.shopDraftComplete
    ? room.shopDraftOrder[room.shopDraftIndex]
    : null;
  const currentDrafter = currentDraftPlayerId
    ? players.find((p) => p.id === currentDraftPlayerId)
    : null;
  const isMyDraftTurn = Boolean(
    !room.shopDraftComplete &&
      currentDraftPlayerId === myPlayerId &&
      me?.status === 'active'
  );

  const eligibility = getSabotageTargetEligibility(players, myPlayerId);
  const eligibilityMap = new Map(eligibility.map((e) => [e.playerId, e]));
  const hasAnyEligibleTarget = eligibility.some((e) => e.eligible);

  const nextRound = room.round + 1;
  const nextIsBoss = isBossRound(nextRound);
  const nextTarget = getRoundTarget(nextRound);

  const handleConfirmSabotage = () => {
    if (!isMyDraftTurn || busy) return;
    if (!hasAnyEligibleTarget) {
      onDraftSabotage('skip', null);
      return;
    }
    if (!selectedTargetId) return;
    const elig = eligibilityMap.get(selectedTargetId);
    if (!elig?.eligible) return;
    onDraftSabotage(selectedToken, selectedTargetId);
    setSelectedTargetId(null);
  };

  return (
    <main className="min-h-screen w-full solatro-table-surface solatro-felt-grain flex flex-col items-center justify-center px-4 py-4">
      <div className="w-full max-w-5xl space-y-3.5 animate-modal-rise">
        {/* Top Header */}
        <div className="rounded-[16px] bg-[#152036] border border-[#263756] px-5 py-3.5 sm:px-6 sm:py-4 shadow-[0_20px_50px_-14px_rgba(0,0,0,0.75)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold tracking-[0.14em] text-[#E6B84C]">
              ROUND {room.round} COMPLETE · SHOP PHASE
            </p>
            <h1
              className="text-[24px] sm:text-[28px] font-extrabold text-[#FBF8F1] leading-tight mt-0.5"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Sabotage Draft &amp; Bonus Shoppe
            </h1>
            <p className="text-[12px] text-[#9FB0CB] mt-0.5">
              Descending score draft order (leader picks 1st). Anti-dogpile lock limits each player to 1 sabotage per shop.
            </p>
          </div>

          <div className="flex items-center gap-3 px-4 py-2 rounded-[11px] bg-[#101829] border border-[#E6B84C]/35 shrink-0 self-start sm:self-auto">
            <Sparkles className="w-5 h-5 text-[#E6B84C]" aria-hidden="true" />
            <div>
              <div className="text-[11px] text-[#9FB0CB] leading-none">Your Excess Pts</div>
              <div
                className="text-[22px] font-extrabold text-[#E6B84C] leading-none mt-1 tabular-nums"
                style={{ fontFamily: 'var(--font-display)' }}
                data-testid="showdown-excess-points"
              >
                {me?.excessPoints ?? 0}
              </div>
            </div>
          </div>
        </div>

        {/* Sabotage Draft Panel */}
        <section
          aria-label="Sabotage token draft"
          data-testid="sabotage-draft-panel"
          className="rounded-[16px] bg-[#152036] border border-[#32466B] px-5 py-4 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.7)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[#24334F]">
            <div className="flex items-center gap-2">
              <Target className="w-4 h-4 text-[#E07A6B]" aria-hidden="true" />
              <h2
                className="text-[17px] font-bold text-[#FBF8F1]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Sabotage Draft Order
              </h2>
            </div>

            <span
              className="text-[12px] font-semibold px-2.5 py-1 rounded-full bg-[#101829] border border-[#2C3F63] text-[#DCE4F0]"
              role="status"
              aria-live="polite"
            >
              {room.shopDraftComplete
                ? 'Draft complete — ready up for next round'
                : isMyDraftTurn
                  ? 'Your turn to draft!'
                  : `Waiting for ${currentDrafter?.displayName ?? 'opponent'}…`}
            </span>
          </div>

          {/* Descending Order Chips */}
          <div className="flex flex-wrap items-center gap-2 mt-4" data-testid="draft-order-list">
            {room.shopDraftOrder.map((pid, idx) => {
              const p = players.find((x) => x.id === pid);
              if (!p) return null;
              const isCurrent = !room.shopDraftComplete && idx === room.shopDraftIndex;
              const done = p.sabotagePickedThisShop || idx < room.shopDraftIndex;

              return (
                <div
                  key={pid}
                  className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-[9px] border text-[12px] tabular-nums ${
                    isCurrent
                      ? 'bg-[#E6B84C]/18 border-[#E6B84C] text-[#FBF8F1] font-bold'
                      : done
                        ? 'bg-[#0E1626] border-[#22324D] text-[#7D90B0]'
                        : 'bg-[#101829] border-[#2A3B5B] text-[#C6D2E4]'
                  }`}
                >
                  <span className="font-mono text-[11px] opacity-75">#{idx + 1}</span>
                  {p.isBot && <Bot className="w-3.5 h-3.5 text-[#9FC0F5]" aria-hidden="true" />}
                  <span>{p.displayName}</span>
                  <span className="font-mono text-[11px] text-[#E6B84C]">{p.totalScore}</span>
                  {done && <CheckCircle2 className="w-3.5 h-3.5 text-[#5FC489]" aria-hidden="true" />}
                </div>
              );
            })}
          </div>

          {/* Active Draft Picker (shown when it's your turn) */}
          {isMyDraftTurn && (
            <div className="mt-5 pt-5 border-t border-[#24334F] space-y-4">
              {hasAnyEligibleTarget ? (
                <>
                  <div>
                    <div className="text-[12px] font-semibold text-[#9FB0CB] mb-2">
                      1. Pick a Sabotage Token
                    </div>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {SABOTAGE_TOKENS.map((token) => {
                        const selected = selectedToken === token.id;
                        return (
                          <button
                            key={token.id}
                            type="button"
                            onClick={() => setSelectedToken(token.id)}
                            data-testid={`sabotage-token-${token.id}`}
                            className={`text-left p-3 rounded-[10px] border transition-all cursor-pointer ${
                              selected
                                ? 'bg-[#2C1D22] border-[#E07A6B] text-[#FBF8F1]'
                                : 'bg-[#101829] border-[#24334F] text-[#C6D2E4] hover:border-[#4B638E]'
                            }`}
                          >
                            <div className="font-bold text-[13px]">{token.name}</div>
                            <div className="font-mono text-[11px] text-[#F2A399] mt-0.5">
                              {token.effectLabel}
                            </div>
                            <div className="text-[11px] text-[#8FA2C1] mt-1 leading-snug">
                              {token.description}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="text-[12px] font-semibold text-[#9FB0CB] mb-2">
                      2. Choose Target Opponent (Anti-Dogpile Enforced)
                    </div>
                    <div className="grid sm:grid-cols-3 gap-2.5">
                      {players
                        .filter((p) => p.status === 'active' && p.id !== myPlayerId)
                        .map((opp) => {
                          const elig = eligibilityMap.get(opp.id);
                          const isLocked = !elig?.eligible;
                          const isSelected = selectedTargetId === opp.id && !isLocked;

                          return (
                            <button
                              key={opp.id}
                              type="button"
                              disabled={isLocked}
                              onClick={() => setSelectedTargetId(opp.id)}
                              data-testid={`sabotage-target-${opp.seatIndex}`}
                              className={`text-left p-3 rounded-[10px] border transition-all ${
                                isLocked
                                  ? 'bg-[#0C1322] border-[#22324D] opacity-60 cursor-not-allowed'
                                  : isSelected
                                    ? 'bg-[#E6B84C]/18 border-[#E6B84C] cursor-pointer'
                                    : 'bg-[#101829] border-[#2C3F63] hover:border-[#E6B84C]/65 cursor-pointer'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-[13px] text-[#FBF8F1] truncate flex items-center gap-1.5">
                                  {opp.isBot && <Bot className="w-3.5 h-3.5 text-[#9FC0F5]" aria-hidden="true" />}
                                  {opp.displayName}
                                </span>
                                <span className="font-mono text-[11px] text-[#E6B84C] tabular-nums">
                                  {opp.totalScore} pts
                                </span>
                              </div>
                              <div className="mt-1.5 text-[11px] flex items-center gap-1">
                                {isLocked ? (
                                  <span className="text-[#F2D27E] inline-flex items-center gap-1">
                                    <Lock className="w-3 h-3 shrink-0" aria-hidden="true" />
                                    {elig?.lockedReason ?? 'Locked'}
                                  </span>
                                ) : (
                                  <span className="text-[#5FC489]">Eligible target</span>
                                )}
                              </div>
                            </button>
                          );
                        })}
                    </div>
                  </div>
                </>
              ) : (
                <div className="p-3.5 rounded-[10px] bg-[#101829] border border-[#E6B84C]/40 text-[13px] text-[#F2D27E] flex items-center gap-2">
                  <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>All active opponents are protected by the Anti-Dogpile Lock for this shop. You may pass cleanly.</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => onDraftSabotage('skip', null)}
                  data-testid="sabotage-skip-btn"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[9px] bg-[#101829] border border-[#2C3F63] text-[13px] font-medium text-[#C6D2E4] hover:border-[#4B638E] cursor-pointer"
                >
                  <SkipForward className="w-4 h-4" aria-hidden="true" />
                  <span>Skip</span>
                </button>

                {hasAnyEligibleTarget && (
                  <button
                    type="button"
                    disabled={busy || !selectedTargetId}
                    onClick={handleConfirmSabotage}
                    data-testid="sabotage-confirm-btn"
                    className={`inline-flex items-center gap-1.5 px-5 py-2 rounded-[9px] text-[13px] font-bold transition-all ${
                      selectedTargetId && !busy
                        ? 'bg-[#C85A53] text-[#FBF8F1] hover:bg-[#D96962] cursor-pointer'
                        : 'bg-[#261D24] text-[#7A6A6E] cursor-not-allowed'
                    }`}
                  >
                    <Zap className="w-4 h-4" aria-hidden="true" />
                    <span>Apply Sabotage</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Anti-dogpile status badges for everyone */}
          <div className="mt-4 pt-3 border-t border-[#22324D] flex flex-wrap gap-2">
            {players
              .filter((p) => p.status === 'active')
              .map((p) => {
                if (p.pendingSabotages.length === 0) return null;
                const latest = p.pendingSabotages[p.pendingSabotages.length - 1];
                const tok = SABOTAGE_TOKENS.find((t) => t.id === latest.tokenId);
                return (
                  <span
                    key={`pending-${p.id}`}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#2E1A1E] border border-[#C85A53]/50 text-[11px] text-[#F5B7B1]"
                  >
                    <Lock className="w-3 h-3" aria-hidden="true" />
                    <strong>{p.displayName}</strong> locked · {tok?.name ?? 'Sabotage'} by {p.sabotageTargetedByName ?? latest.fromName}
                  </span>
                );
              })}
          </div>
        </section>

        {/* Personal Bonus Shoppe */}
        {me && me.status === 'active' && (
          <section className="rounded-[16px] bg-[#152036] border border-[#263756] px-5 py-3.5 shadow-[0_18px_40px_-14px_rgba(0,0,0,0.7)]">
            <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-[#24334F]">
              <h2
                className="text-[16px] font-bold text-[#FBF8F1]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Your Bonus Shoppe
              </h2>
              <span className="text-[12px] text-[#8FA2C1]">
                {me.shieldSavedThisRound
                  ? 'Shield broke to save you! (0 excess pts)'
                  : 'Unspent excess points expire next round'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 mt-3">
              {SHOP_ITEMS.map((item) => {
                const owned = me.inventory[item.id];
                const affordable = !owned && me.excessPoints >= item.cost;

                return (
                  <div
                    key={item.id}
                    className={`p-3.5 rounded-[11px] border flex flex-col justify-between gap-3 ${
                      owned
                        ? 'bg-[#121D33] border-[#E6B84C]/40'
                        : affordable
                          ? 'bg-[#101829] border-[#2C3F63] hover:border-[#E6B84C]/60'
                          : 'bg-[#0E1626] border-[#1F2D46] opacity-70'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <ShopItemIcon id={item.id} />
                          <span className="text-[14px] font-bold text-[#FBF8F1]">{item.name}</span>
                        </div>
                        <span className="font-mono font-bold text-[14px] text-[#E6B84C] tabular-nums">
                          {item.cost}
                        </span>
                      </div>
                      <p className="text-[12px] text-[#9FB0CB] mt-1 leading-snug">
                        {item.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#1E2C45]">
                      <span className={`text-[11px] ${owned ? 'text-[#E6B84C]' : 'text-[#8FA2C1]'}`}>
                        {owned ? 'Owned' : item.effectLabel}
                      </span>
                      <button
                        type="button"
                        disabled={!affordable || busy}
                        onClick={() => onPurchaseItem(item.id)}
                        data-showdown-buy={item.id}
                        className={`px-3 py-1 rounded-[7px] text-[12px] font-semibold transition-all ${
                          affordable
                            ? 'bg-[#E6B84C] text-[#0B1221] hover:bg-[#F0C764] cursor-pointer'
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
          </section>
        )}

        {error && (
          <div role="alert" className="px-4 py-2.5 rounded-[10px] bg-[#361A1D] border border-[#C85A53]/70 text-[13px] text-[#F8D0CC]">
            {error}
          </div>
        )}

        {/* Footer Ready Bar */}
        <div className="rounded-[16px] bg-[#152036] border border-[#263756] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 text-[13px] text-[#9FB0CB] tabular-nums">
            <span>
              Next: <strong className="text-[#FBF8F1]">Round {nextRound}</strong>
              {nextIsBoss ? (
                <span className="ml-1.5 text-[11px] font-semibold px-1.5 py-0.5 rounded bg-[#361A1D] text-[#F29C90] border border-[#C85A53]/50">
                  BOSS SELECT
                </span>
              ) : null}
            </span>
            <span className="text-[#46597A]">·</span>
            <span>Base target {nextTarget}</span>
          </div>

          {me?.status === 'active' ? (
            <button
              type="button"
              disabled={busy || !room.shopDraftComplete}
              onClick={onToggleReady}
              data-testid="shop-ready-btn"
              className={`inline-flex items-center justify-center gap-2 px-7 py-3 rounded-[10px] font-bold text-[14px] transition-all whitespace-nowrap ${
                me.shopReady
                  ? 'bg-[#1B3A2D] border border-[#5FC489]/60 text-[#8AE0AD] cursor-pointer'
                  : room.shopDraftComplete
                    ? 'bg-[#E6B84C] text-[#0B1221] shadow-[0_3px_0_#B88A26] hover:bg-[#F0C764] cursor-pointer'
                    : 'bg-[#1D2A42] text-[#6E81A1] border border-[#2B3D5E] cursor-not-allowed'
              }`}
            >
              {me.shopReady ? (
                <>
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  <span>Ready — Waiting for others</span>
                </>
              ) : (
                <>
                  <span>{nextIsBoss ? `Enter Boss Select (R${nextRound})` : `Ready for Round ${nextRound}`}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </>
              )}
            </button>
          ) : (
            <span className="text-[13px] text-[#E07A6B] font-semibold">
              You were eliminated — spectating remaining players
            </span>
          )}
        </div>
      </div>
    </main>
  );
}
