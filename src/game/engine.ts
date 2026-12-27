import { evaluatePokerHand } from './poker';
import {
  BASE_DISCARDS,
  BASE_HAND_SIZE,
  BASE_PLAYS,
  BASE_ROUND_TARGET,
  BestStats,
  Card,
  EvaluatedHand,
  GameState,
  Inventory,
  MAX_SELECTED_CARDS,
  POCKET_POINTS_AMOUNT,
  RANKS,
  SHOP_ITEMS,
  ShopItemId,
  SortMode,
  SUITS,
  TARGET_STEP,
  TableEvent,
} from './types';

export type Rng = () => number;

const BEST_STATS_KEY = 'solatro_best_stats_v1';

const SUIT_ORDER: Record<string, number> = {
  spades: 0,
  hearts: 1,
  clubs: 2,
  diamonds: 3,
};

export function createEmptyInventory(): Inventory {
  return {
    extra_card: false,
    extra_discard: false,
    pocket_points: false,
    extra_hand: false,
    double_score: false,
    shield: false,
  };
}

export function getEffectiveHandSize(state: GameState): number {
  return BASE_HAND_SIZE + (state.extraCardActive ? 1 : 0);
}

export function getEffectiveMaxPlays(state: GameState): number {
  return BASE_PLAYS + (state.extraHandActive ? 1 : 0);
}

export function getEffectiveMaxDiscards(state: GameState): number {
  return BASE_DISCARDS + (state.extraDiscardActive ? 1 : 0);
}

export function getRoundTarget(round: number): number {
  return BASE_ROUND_TARGET + (round - 1) * TARGET_STEP;
}

export function createDeck(excludeJokerIndex?: 1 | 2 | null): Card[] {
  const deck: Card[] = [];

  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({
        id: `${suit}-${rank}`,
        isJoker: false,
        suit,
        rank,
      });
    }
  }

  if (excludeJokerIndex !== 1) {
    deck.push({ id: 'joker-1', isJoker: true, jokerIndex: 1 });
  }
  if (excludeJokerIndex !== 2) {
    deck.push({ id: 'joker-2', isJoker: true, jokerIndex: 2 });
  }

  return deck;
}

export function shuffleCards<T>(items: T[], rng: Rng = Math.random): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

export function sortHand(cards: Card[], mode: SortMode): Card[] {
  const copy = [...cards];
  copy.sort((a, b) => {
    if (a.isJoker && b.isJoker) return a.jokerIndex - b.jokerIndex;
    if (a.isJoker) return -1;
    if (b.isJoker) return 1;
    if (mode === 'rank') {
      if (b.rank !== a.rank) return b.rank - a.rank;
      return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    }
    if (SUIT_ORDER[a.suit] !== SUIT_ORDER[b.suit]) {
      return SUIT_ORDER[a.suit] - SUIT_ORDER[b.suit];
    }
    return b.rank - a.rank;
  });
  return copy;
}

function nextEvent(
  state: GameState,
  kind: TableEvent['kind'],
  title: string,
  detail: string
): TableEvent {
  state.eventCounter += 1;
  return {
    id: state.eventCounter,
    kind,
    title,
    detail,
  };
}

/**
 * Draws cards from state.deck until state.hand.length === getEffectiveHandSize(state).
 * Handles Joker banking & 2nd-Joker double destruction immediately and replaces in hand.
 * Reshuffles discardPile into deck if deck runs empty mid-round.
 */
export function drawToHandSize(
  inputState: GameState,
  rng: Rng = Math.random,
  targetHandSize?: number
): { state: GameState; drawnCardIds: string[]; jokerEvents: TableEvent['kind'][] } {
  const state: GameState = {
    ...inputState,
    inventory: { ...inputState.inventory },
    deck: [...inputState.deck],
    hand: [...inputState.hand],
    discardPile: [...inputState.discardPile],
  };

  const limit = targetHandSize ?? getEffectiveHandSize(state);
  const drawnCardIds: string[] = [];
  const jokerEvents: TableEvent['kind'][] = [];
  let safetyCounter = 0;

  while (state.hand.length < limit && safetyCounter < 120) {
    safetyCounter += 1;

    if (state.deck.length === 0) {
      if (state.discardPile.length === 0) break;
      state.deck = shuffleCards(state.discardPile, rng);
      state.discardPile = [];
    }

    const card = state.deck.pop();
    if (!card) break;

    if (card.isJoker) {
      if (state.bankedJoker === null) {
        state.bankedJoker = card;
        state.jokersBankedTotal += 1;
        jokerEvents.push('joker_banked');
        state.lastEvent = nextEvent(
          state,
          'joker_banked',
          'Joker banked',
          'Wildcard stored in your slot and replaced in hand.'
        );
      } else {
        // Drawing a 2nd Joker while holding one destroys BOTH.
        state.bankedJoker = null;
        state.includeBankedJoker = false;
        state.jokersDestroyedTotal += 1;
        jokerEvents.push('joker_destroyed');
        state.lastEvent = nextEvent(
          state,
          'joker_destroyed',
          'Both Jokers destroyed',
          'You drew a second Joker while holding one. Slot cleared and card replaced.'
        );
      }
      continue;
    }

    state.hand.push(card);
    drawnCardIds.push(card.id);
  }

  state.hand = sortHand(state.hand, state.sortMode);
  return { state, drawnCardIds, jokerEvents };
}

export function createInitialTitleState(): GameState {
  return {
    phase: 'title',
    round: 1,
    roundTarget: BASE_ROUND_TARGET,
    roundScore: 0,
    totalScore: 0,
    excessPoints: 0,
    inventory: createEmptyInventory(),
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
    doubleScoreArmed: false,
    shieldSavedThisRound: false,
    playsLeft: BASE_PLAYS,
    discardsLeft: BASE_DISCARDS,
    deck: createDeck(null),
    hand: [],
    discardPile: [],
    bankedJoker: null,
    selectedCardIds: [],
    includeBankedJoker: false,
    sortMode: 'rank',
    lastEvent: null,
    lastPlayedHand: null,
    bestHandPlayed: null,
    roundsCleared: 0,
    handsPlayedTotal: 0,
    jokersBankedTotal: 0,
    jokersDestroyedTotal: 0,
    eventCounter: 0,
  };
}

export function startNewRun(rng: Rng = Math.random): {
  state: GameState;
  drawnCardIds: string[];
  jokerEvents: TableEvent['kind'][];
} {
  const base = createInitialTitleState();
  base.phase = 'playing';
  base.deck = shuffleCards(createDeck(null), rng);
  return drawToHandSize(base, rng);
}

export function getSelectedCards(state: GameState): Card[] {
  const handSelected = state.selectedCardIds
    .map((id) => state.hand.find((c) => c.id === id))
    .filter((c): c is Card => Boolean(c));

  if (state.includeBankedJoker && state.bankedJoker) {
    return [...handSelected, state.bankedJoker];
  }
  return handSelected;
}

export function isDoubleScoreReady(state: GameState): boolean {
  return state.inventory.double_score && state.doubleScoreArmed;
}

export function getLiveHandPreview(
  state: GameState
): (EvaluatedHand & { effectivePoints: number; doubled: boolean }) | null {
  const selected = getSelectedCards(state);
  if (selected.length === 0) return null;
  const evaluated = evaluatePokerHand(selected);
  if (!evaluated) return null;
  const doubled = isDoubleScoreReady(state);
  const effectivePoints = doubled ? evaluated.points * 2 : evaluated.points;
  return { ...evaluated, effectivePoints, doubled };
}

export function toggleCardSelection(state: GameState, cardId: string): GameState {
  if (state.phase !== 'playing') return state;
  const isSelected = state.selectedCardIds.includes(cardId);
  if (isSelected) {
    return {
      ...state,
      selectedCardIds: state.selectedCardIds.filter((id) => id !== cardId),
    };
  }
  const currentTotal =
    state.selectedCardIds.length + (state.includeBankedJoker && state.bankedJoker ? 1 : 0);
  if (currentTotal >= MAX_SELECTED_CARDS) {
    return state;
  }
  return {
    ...state,
    selectedCardIds: [...state.selectedCardIds, cardId],
  };
}

export function toggleBankedJokerSelection(state: GameState): GameState {
  if (state.phase !== 'playing' || !state.bankedJoker) return state;
  if (state.includeBankedJoker) {
    return { ...state, includeBankedJoker: false };
  }
  if (state.selectedCardIds.length >= MAX_SELECTED_CARDS) {
    return state;
  }
  return { ...state, includeBankedJoker: true };
}

export function clearSelection(state: GameState): GameState {
  return {
    ...state,
    selectedCardIds: [],
    includeBankedJoker: false,
  };
}

export function changeSortMode(state: GameState, mode: SortMode): GameState {
  return {
    ...state,
    sortMode: mode,
    hand: sortHand(state.hand, mode),
  };
}

/**
 * Toggles Double Score ON/OFF for the next single played hand.
 * Only works while holding Double Score in inventory during active play.
 */
export function toggleDoubleScore(state: GameState): GameState {
  if (state.phase !== 'playing' || !state.inventory.double_score) return state;
  return {
    ...state,
    doubleScoreArmed: !state.doubleScoreArmed,
  };
}

/**
 * Activates a held Bonus Shoppe consumable during active play.
 * - extra_card: +1 hand size for the current round and immediately draws 1 card.
 * - extra_discard: +1 discard for the current round.
 * - extra_hand: +1 play for the current round.
 * - pocket_points: +25 points added immediately to current round score.
 * - double_score: toggles arming ON/OFF via toggleDoubleScore.
 * - shield: passive; cannot be manually activated.
 */
export function activateBonusItem(
  inputState: GameState,
  itemId: ShopItemId,
  rng: Rng = Math.random
): {
  state: GameState;
  drawnCardIds: string[];
  jokerEvents: TableEvent['kind'][];
} | null {
  if (inputState.phase !== 'playing') return null;
  if (!inputState.inventory[itemId]) return null;
  if (itemId === 'shield') return null;

  if (itemId === 'double_score') {
    const toggled = toggleDoubleScore(inputState);
    return { state: toggled, drawnCardIds: [], jokerEvents: [] };
  }

  const next: GameState = {
    ...inputState,
    inventory: { ...inputState.inventory, [itemId]: false },
  };

  if (itemId === 'extra_card') {
    next.extraCardActive = true;
    next.lastEvent = nextEvent(
      next,
      'bonus_activated',
      'Extra Card activated',
      'Hand size is +1 for the rest of this round.'
    );
    return drawToHandSize(next, rng);
  }

  if (itemId === 'extra_discard') {
    next.extraDiscardActive = true;
    next.discardsLeft += 1;
    next.lastEvent = nextEvent(
      next,
      'bonus_activated',
      'Extra Discard activated',
      '+1 discard added for this round.'
    );
    return { state: next, drawnCardIds: [], jokerEvents: [] };
  }

  if (itemId === 'extra_hand') {
    next.extraHandActive = true;
    next.playsLeft += 1;
    next.lastEvent = nextEvent(
      next,
      'bonus_activated',
      'Extra Hand activated',
      '+1 play added for this round.'
    );
    return { state: next, drawnCardIds: [], jokerEvents: [] };
  }

  // pocket_points
  next.roundScore += POCKET_POINTS_AMOUNT;
  next.totalScore += POCKET_POINTS_AMOUNT;
  next.lastEvent = nextEvent(
    next,
    'bonus_activated',
    'Pocket Points activated',
    `+${POCKET_POINTS_AMOUNT} points added to your score.`
  );
  return { state: next, drawnCardIds: [], jokerEvents: [] };
}

export function resolveEndOfRound(inputState: GameState): GameState {
  const state: GameState = {
    ...inputState,
    inventory: { ...inputState.inventory },
    // Leaving Double Score armed without playing a hand preserves it disarmed in inventory.
    doubleScoreArmed: false,
    // One-round boosts expire when the round ends.
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
  };

  if (state.roundScore >= state.roundTarget) {
    const excess = Math.max(0, state.roundScore - state.roundTarget);
    state.phase = 'shop';
    state.excessPoints = excess;
    state.roundsCleared += 1;
    state.shieldSavedThisRound = false;
    state.selectedCardIds = [];
    state.includeBankedJoker = false;
    state.lastEvent = nextEvent(
      state,
      'round_cleared',
      `Round ${state.round} cleared`,
      excess > 0
        ? `You earned ${excess} excess points for the Bonus Shoppe.`
        : 'Target met exactly. No excess points this round.'
    );
    return state;
  }

  // Missed the target
  if (state.inventory.shield) {
    state.inventory.shield = false;
    state.phase = 'shop';
    state.excessPoints = 0;
    state.roundsCleared += 1;
    state.shieldSavedThisRound = true;
    state.selectedCardIds = [];
    state.includeBankedJoker = false;
    state.lastEvent = nextEvent(
      state,
      'shield_saved',
      'Shield saved your run',
      `Target missed by ${state.roundTarget - state.roundScore}. Shield broke to advance.`
    );
    return state;
  }

  state.phase = 'gameover';
  state.excessPoints = 0;
  state.selectedCardIds = [];
  state.includeBankedJoker = false;
  return state;
}

export function applyPlayHand(
  inputState: GameState,
  rng: Rng = Math.random
): {
  state: GameState;
  playedCards: Card[];
  evaluated: EvaluatedHand;
  effectivePoints: number;
  doubled: boolean;
  drawnCardIds: string[];
  jokerEvents: TableEvent['kind'][];
  roundEnded: boolean;
} | null {
  if (inputState.phase !== 'playing' || inputState.playsLeft <= 0) return null;
  const selectedCards = getSelectedCards(inputState);
  if (selectedCards.length === 0 || selectedCards.length > MAX_SELECTED_CARDS) return null;

  const evaluated = evaluatePokerHand(selectedCards);
  if (!evaluated) return null;

  const usedJoker = Boolean(inputState.includeBankedJoker && inputState.bankedJoker);
  const doubled = isDoubleScoreReady(inputState);
  const effectivePoints = doubled ? evaluated.points * 2 : evaluated.points;

  let next: GameState = {
    ...inputState,
    inventory: {
      ...inputState.inventory,
      // Double Score is consumed after doubling one single hand.
      double_score: doubled ? false : inputState.inventory.double_score,
    },
    doubleScoreArmed: false,
    roundScore: inputState.roundScore + effectivePoints,
    totalScore: inputState.totalScore + effectivePoints,
    playsLeft: inputState.playsLeft - 1,
    handsPlayedTotal: inputState.handsPlayedTotal + 1,
    hand: inputState.hand.filter((c) => !inputState.selectedCardIds.includes(c.id)),
    discardPile: [
      ...inputState.discardPile,
      ...inputState.hand.filter((c) => inputState.selectedCardIds.includes(c.id)),
    ],
    bankedJoker: usedJoker ? null : inputState.bankedJoker,
    selectedCardIds: [],
    includeBankedJoker: false,
    lastPlayedHand: {
      round: inputState.round,
      label: evaluated.label,
      points: effectivePoints,
      doubled,
      usedJoker,
      cards: selectedCards,
    },
  };

  if (
    !next.bestHandPlayed ||
    effectivePoints > next.bestHandPlayed.points ||
    (effectivePoints === next.bestHandPlayed.points &&
      evaluated.strength > next.bestHandPlayed.strength)
  ) {
    next.bestHandPlayed = {
      label: evaluated.label,
      points: effectivePoints,
      strength: evaluated.strength,
    };
  }

  let drawnCardIds: string[] = [];
  let jokerEvents: TableEvent['kind'][] = [];
  let roundEnded = false;

  if (next.playsLeft <= 0) {
    next = resolveEndOfRound(next);
    roundEnded = true;
  } else {
    const drawResult = drawToHandSize(next, rng);
    next = drawResult.state;
    drawnCardIds = drawResult.drawnCardIds;
    jokerEvents = drawResult.jokerEvents;
  }

  return {
    state: next,
    playedCards: selectedCards,
    evaluated,
    effectivePoints,
    doubled,
    drawnCardIds,
    jokerEvents,
    roundEnded,
  };
}

export function applyDiscard(
  inputState: GameState,
  rng: Rng = Math.random
): {
  state: GameState;
  discardedCards: Card[];
  drawnCardIds: string[];
  jokerEvents: TableEvent['kind'][];
} | null {
  if (inputState.phase !== 'playing' || inputState.discardsLeft <= 0) return null;
  if (
    inputState.selectedCardIds.length === 0 ||
    inputState.selectedCardIds.length > MAX_SELECTED_CARDS
  ) {
    return null;
  }

  const discardedCards = inputState.hand.filter((c) => inputState.selectedCardIds.includes(c.id));
  if (discardedCards.length === 0) return null;

  const base: GameState = {
    ...inputState,
    inventory: { ...inputState.inventory },
    discardsLeft: inputState.discardsLeft - 1,
    hand: inputState.hand.filter((c) => !inputState.selectedCardIds.includes(c.id)),
    selectedCardIds: [],
    includeBankedJoker: false,
  };

  const drawResult = drawToHandSize(base, rng);
  drawResult.state.discardPile = [...drawResult.state.discardPile, ...discardedCards];
  return {
    state: drawResult.state,
    discardedCards,
    drawnCardIds: drawResult.drawnCardIds,
    jokerEvents: drawResult.jokerEvents,
  };
}

export function finishRoundEarly(state: GameState): GameState {
  if (state.phase !== 'playing' || state.roundScore < state.roundTarget) return state;
  return resolveEndOfRound(state);
}

export function canPurchaseShopItem(state: GameState, itemId: ShopItemId): boolean {
  if (state.phase !== 'shop') return false;
  const item = SHOP_ITEMS.find((i) => i.id === itemId);
  if (!item) return false;
  // Strictly one instance of each Bonus Shoppe item can be owned at a time.
  if (state.inventory[itemId]) return false;
  if (state.excessPoints < item.cost) return false;
  return true;
}

export function purchaseShopItem(inputState: GameState, itemId: ShopItemId): GameState {
  if (!canPurchaseShopItem(inputState, itemId)) return inputState;
  const item = SHOP_ITEMS.find((i) => i.id === itemId)!;

  const state: GameState = {
    ...inputState,
    excessPoints: inputState.excessPoints - item.cost,
    inventory: {
      ...inputState.inventory,
      [itemId]: true,
    },
  };

  state.lastEvent = nextEvent(
    state,
    'shop_purchase',
    `Bought ${item.name}`,
    item.effectLabel
  );

  return state;
}

export function startNextRound(
  inputState: GameState,
  rng: Rng = Math.random
): {
  state: GameState;
  drawnCardIds: string[];
  jokerEvents: TableEvent['kind'][];
} {
  const nextRound = inputState.round + 1;
  const heldJokerIndex = inputState.bankedJoker ? inputState.bankedJoker.jokerIndex : null;
  const freshDeck = shuffleCards(createDeck(heldJokerIndex), rng);

  const base: GameState = {
    ...inputState,
    phase: 'playing',
    round: nextRound,
    roundTarget: getRoundTarget(nextRound),
    roundScore: 0,
    // Unspent excess points expire between rounds
    excessPoints: 0,
    // Held unactivated inventory persists across rounds; one-round boosts start inactive.
    inventory: { ...inputState.inventory },
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
    doubleScoreArmed: false,
    shieldSavedThisRound: false,
    playsLeft: BASE_PLAYS,
    discardsLeft: BASE_DISCARDS,
    deck: freshDeck,
    hand: [],
    discardPile: [],
    selectedCardIds: [],
    includeBankedJoker: false,
    lastEvent: null,
  };

  return drawToHandSize(base, rng);
}

export function loadBestStats(): BestStats {
  const fallback: BestStats = {
    bestRound: 0,
    bestTotalScore: 0,
    bestHandLabel: '—',
    bestHandPoints: 0,
  };
  try {
    if (typeof window === 'undefined' || !window.localStorage) return fallback;
    const raw = window.localStorage.getItem(BEST_STATS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<BestStats>;
    return {
      bestRound: typeof parsed.bestRound === 'number' ? parsed.bestRound : 0,
      bestTotalScore: typeof parsed.bestTotalScore === 'number' ? parsed.bestTotalScore : 0,
      bestHandLabel: typeof parsed.bestHandLabel === 'string' ? parsed.bestHandLabel : '—',
      bestHandPoints: typeof parsed.bestHandPoints === 'number' ? parsed.bestHandPoints : 0,
    };
  } catch {
    return fallback;
  }
}

export function saveBestStats(state: GameState): BestStats {
  const current = loadBestStats();
  const next: BestStats = {
    bestRound: Math.max(current.bestRound, state.round),
    bestTotalScore: Math.max(current.bestTotalScore, state.totalScore),
    bestHandLabel:
      state.bestHandPlayed && state.bestHandPlayed.points >= current.bestHandPoints
        ? state.bestHandPlayed.label
        : current.bestHandLabel,
    bestHandPoints: Math.max(current.bestHandPoints, state.bestHandPlayed?.points ?? 0),
  };
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(BEST_STATS_KEY, JSON.stringify(next));
    }
  } catch {
    // Ignore storage quota or sandbox errors
  }
  return next;
}
