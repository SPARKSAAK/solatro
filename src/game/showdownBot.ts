import { Rng } from './engine';
import { evaluatePokerHand } from './poker';
import {
  getEffectiveRoundParams,
  getEligibleSabotageTargets,
  scoreShowdownHand,
} from './showdownRules';
import {
  BossModifierId,
  BotDifficulty,
  SABOTAGE_TOKENS,
  SabotagePickToken,
  ShowdownPlayer,
  ShowdownPrivateHand,
} from './showdownTypes';
import {
  Card,
  Inventory,
  MAX_SELECTED_CARDS,
  POCKET_POINTS_AMOUNT,
  SHOP_ITEMS,
  ShopItemId,
} from './types';

/**
 * Picks a Boss modifier from the 3 offered options.
 */
export function chooseBotBossOption(
  options: BossModifierId[],
  difficulty: BotDifficulty,
  rng: Rng = Math.random
): BossModifierId {
  if (options.length === 0) return 'short_hand';
  if (difficulty === 'relaxed') {
    return options[Math.floor(rng() * options.length)];
  }
  // Sharp/balanced bots prefer manageable modifiers like high_stakes (bonus excess) or two_plays (+15/hand)
  const preferenceOrder: BossModifierId[] = [
    'two_plays',
    'high_stakes',
    'hearts_tax',
    'no_pair_padding',
    'tight_discards',
    'short_hand',
    'double_step',
    'wild_drought',
  ];
  for (const preferred of preferenceOrder) {
    if (options.includes(preferred)) return preferred;
  }
  return options[0];
}

export type BotRoundDecision =
  | { type: 'activate_bonus'; itemId: Exclude<ShopItemId, 'shield'> }
  | { type: 'discard'; cardIds: string[] }
  | { type: 'play'; cardIds: string[]; includeJoker: boolean; armDouble: boolean }
  | { type: 'finish_early' };

interface ScoredCandidate {
  cardIds: string[];
  includeJoker: boolean;
  points: number;
  strength: number;
  tieBreaker: number;
}

/**
 * Finds the best 1..5 card play combination in a bot's hand (including banked Joker when available).
 * With at most 9 cards, C(9,5) = 126 combinations — runs in < 0.3ms!
 */
function findBestPlay(
  hand: Card[],
  player: ShowdownPlayer,
  bossId: BossModifierId | null,
  isFirstHandOfRound: boolean
): ScoredCandidate | null {
  if (hand.length === 0) return null;

  let best: ScoredCandidate | null = null;
  const maxHandPick = Math.min(MAX_SELECTED_CARDS, hand.length);

  const consider = (subset: Card[], includeJoker: boolean) => {
    const evaluated = evaluatePokerHand(subset);
    if (!evaluated) return;
    const scored = scoreShowdownHand(
      evaluated,
      subset,
      false,
      bossId,
      player.activeEffects,
      isFirstHandOfRound
    );
    const candidate: ScoredCandidate = {
      cardIds: subset.filter((c) => !c.isJoker).map((c) => c.id),
      includeJoker,
      points: scored.finalPoints,
      strength: evaluated.strength,
      tieBreaker: evaluated.tieBreaker,
    };

    if (
      !best ||
      candidate.points > best.points ||
      (candidate.points === best.points && candidate.strength > best.strength) ||
      (candidate.points === best.points &&
        candidate.strength === best.strength &&
        candidate.tieBreaker > best.tieBreaker)
    ) {
      best = candidate;
    }
  };

  // Search 5-card subsets (and fallback to smaller if hand < 5)
  const targetSize = maxHandPick;
  const combo: Card[] = [];

  const recurse = (start: number, size: number, withJoker: boolean) => {
    if (combo.length === size) {
      if (withJoker && player.bankedJoker) {
        consider([...combo, player.bankedJoker], true);
      } else {
        consider(combo, false);
      }
      return;
    }
    for (let i = start; i <= hand.length - (size - combo.length); i += 1) {
      combo.push(hand[i]);
      recurse(i + 1, size, withJoker);
      combo.pop();
    }
  };

  // Try without Joker
  recurse(0, targetSize, false);
  // Also try with Joker (4 cards from hand + Joker if hand >= 4)
  if (player.bankedJoker) {
    const withJokerSize = Math.min(MAX_SELECTED_CARDS - 1, hand.length);
    recurse(0, withJokerSize, true);
  }

  return best;
}

/**
 * Chooses weak cards to discard when hunting for a Flush, Straight, or Trips.
 */
function pickDiscardCards(hand: Card[], bestCardIds: Set<string>): string[] {
  const rankCounts = new Map<number, number>();
  const suitCounts = new Map<string, number>();

  for (const card of hand) {
    if (card.isJoker) continue;
    rankCounts.set(card.rank, (rankCounts.get(card.rank) ?? 0) + 1);
    suitCounts.set(card.suit, (suitCounts.get(card.suit) ?? 0) + 1);
  }

  const dominantSuit = Array.from(suitCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
  const dominantSuitCount = dominantSuit ? (suitCounts.get(dominantSuit) ?? 0) : 0;

  const ranked = [...hand]
    .filter((c) => !c.isJoker)
    .sort((a, b) => {
      if (a.isJoker || b.isJoker) return 0;
      const aKeep =
        (rankCounts.get(a.rank) ?? 0) * 10 +
        (dominantSuitCount >= 3 && a.suit === dominantSuit ? 14 : 0) +
        (bestCardIds.has(a.id) ? 4 : 0) +
        a.rank * 0.4;
      const bKeep =
        (rankCounts.get(b.rank) ?? 0) * 10 +
        (dominantSuitCount >= 3 && b.suit === dominantSuit ? 14 : 0) +
        (bestCardIds.has(b.id) ? 4 : 0) +
        b.rank * 0.4;
      return aKeep - bKeep;
    });

  return ranked.slice(0, Math.min(3, Math.max(1, ranked.length))).map((c) => c.id);
}

/**
 * Computes a single live action for a CPU bot during PLAYING.
 */
export function chooseBotAction(
  player: ShowdownPlayer,
  privateHand: ShowdownPrivateHand,
  round: number,
  bossId: BossModifierId | null,
  difficulty: BotDifficulty,
  rng: Rng = Math.random
): BotRoundDecision {
  const params = getEffectiveRoundParams(
    round,
    bossId,
    player.activeEffects,
    player.extraCardActive,
    player.extraDiscardActive,
    player.extraHandActive
  );
  const gap = params.target - player.roundScore;
  const isFirstHand = player.playedHandsThisRound.length === 0;

  // Activate held Pocket Points if close to target or low plays
  if (player.inventory.pocket_points && gap > 0 && (gap <= POCKET_POINTS_AMOUNT || player.playsLeft <= 1)) {
    return { type: 'activate_bonus', itemId: 'pocket_points' };
  }

  // Activate Extra Card / Extra Hand early when chasing target
  if (player.inventory.extra_card && gap > 0 && player.playsLeft >= 1) {
    return { type: 'activate_bonus', itemId: 'extra_card' };
  }
  if (player.inventory.extra_hand && gap > 0 && player.playsLeft === 1) {
    return { type: 'activate_bonus', itemId: 'extra_hand' };
  }

  const best = findBestPlay(privateHand.hand, player, bossId, isFirstHand);
  if (!best) {
    return { type: 'finish_early' };
  }

  // Decide whether to discard for a stronger hand
  const discardThreshold = difficulty === 'sharp' ? 35 : difficulty === 'balanced' ? 25 : 15;
  const shouldDiscard =
    player.discardsLeft > 0 &&
    best.points < discardThreshold &&
    (best.points < gap || difficulty === 'sharp') &&
    (difficulty !== 'relaxed' || rng() < 0.65);

  if (shouldDiscard) {
    const keepIds = new Set(best.cardIds);
    const toDiscard = pickDiscardCards(privateHand.hand, keepIds);
    if (toDiscard.length > 0) {
      return { type: 'discard', cardIds: toDiscard };
    }
  }

  // Relaxed bot occasionally drops a suboptimal card play instead of optimal
  if (difficulty === 'relaxed' && rng() < 0.3 && privateHand.hand.length >= 2) {
    const slice = privateHand.hand.slice(0, Math.min(3, privateHand.hand.length));
    return {
      type: 'play',
      cardIds: slice.map((c) => c.id),
      includeJoker: false,
      armDouble: false,
    };
  }

  // Don't waste a Joker on a weak hand if we still have plays left and aren't desperate
  const savingJoker =
    best.includeJoker &&
    player.playsLeft > 1 &&
    best.points < 40 &&
    difficulty === 'sharp';

  if (savingJoker) {
    const noJokerPlayer = { ...player, bankedJoker: null };
    const alt = findBestPlay(privateHand.hand, noJokerPlayer, bossId, isFirstHand);
    if (alt) {
      return {
        type: 'play',
        cardIds: alt.cardIds,
        includeJoker: false,
        armDouble: false,
      };
    }
  }

  const armDouble =
    player.inventory.double_score &&
    (best.points >= 30 || player.playsLeft === 1) &&
    (gap > 0 || best.points >= 40);

  return {
    type: 'play',
    cardIds: best.cardIds,
    includeJoker: best.includeJoker,
    armDouble,
  };
}

/**
 * Picks Bonus Shoppe items for a bot during SHOP using its excess points.
 */
export function chooseBotShopPurchases(
  excessPoints: number,
  inventory: Inventory,
  difficulty: BotDifficulty
): ShopItemId[] {
  if (excessPoints < 10) return [];

  const priorities: ShopItemId[] =
    difficulty === 'sharp'
      ? ['shield', 'double_score', 'extra_hand', 'pocket_points', 'extra_discard', 'extra_card']
      : difficulty === 'balanced'
        ? ['double_score', 'shield', 'pocket_points', 'extra_card', 'extra_discard', 'extra_hand']
        : ['extra_card', 'extra_discard', 'pocket_points', 'extra_hand', 'shield', 'double_score'];

  const bought: ShopItemId[] = [];
  let remaining = excessPoints;

  for (const id of priorities) {
    if (inventory[id]) continue;
    const def = SHOP_ITEMS.find((i) => i.id === id);
    if (!def) continue;
    if (remaining >= def.cost) {
      bought.push(id);
      remaining -= def.cost;
    }
  }

  return bought;
}

/**
 * Chooses a Sabotage token and target respecting the Anti-Dogpile Lock!
 * Returns 'skip' if all opponents are protected by anti-dogpile lock.
 */
export function chooseBotSabotagePick(
  players: ShowdownPlayer[],
  botId: string,
  difficulty: BotDifficulty,
  rng: Rng = Math.random
): { tokenId: SabotagePickToken; targetPlayerId: string | null } {
  const eligible = getEligibleSabotageTargets(players, botId);
  if (eligible.length === 0) {
    return { tokenId: 'skip', targetPlayerId: null };
  }

  // Relaxed bot occasionally passes
  if (difficulty === 'relaxed' && rng() < 0.2) {
    return { tokenId: 'skip', targetPlayerId: null };
  }

  // Sharp/balanced bots target the highest-scoring eligible opponent (still respecting anti-dogpile!)
  let target: ShowdownPlayer;
  if (difficulty === 'relaxed') {
    target = eligible[Math.floor(rng() * eligible.length)];
  } else {
    target = [...eligible].sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return b.roundScore - a.roundScore;
    })[0];
  }

  const tokenPool =
    difficulty === 'sharp'
      ? (['shrink_hand', 'tax_target', 'freeze_discard', 'joker_jam'] as const)
      : SABOTAGE_TOKENS.map((t) => t.id);

  const tokenId =
    difficulty === 'sharp'
      ? tokenPool[0]
      : tokenPool[Math.floor(rng() * tokenPool.length)];

  return { tokenId, targetPlayerId: target.id };
}
