import { evaluatePokerHand } from './poker';
import {
  BASE_DISCARDS,
  BASE_HAND_SIZE,
  BASE_PLAYS,
  BASE_ROUND_TARGET,
  BestStats,
  Card,
  DuelPlayerState,
  EvaluatedHand,
  GameState,
  Inventory,
  MatchConfig,
  MAX_SELECTED_CARDS,
  POCKET_POINTS_AMOUNT,
  RANKS,
  RoundScoreRecord,
  SABOTAGE_DISCARD_PENALTY,
  SABOTAGE_TARGET_PENALTY,
  SabotageKind,
  SabotageNotice,
  SEVEN_ROUND_LIMIT,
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

export function generateRoomCode(rng: Rng = Math.random): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i += 1) {
    suffix += chars[Math.floor(rng() * chars.length)];
  }
  return `SLT-${suffix}`;
}

export function createDefaultMatchConfig(overrides?: Partial<MatchConfig>): MatchConfig {
  return {
    roomName: overrides?.roomName?.trim() || 'High-Stakes Table',
    roomCode: overrides?.roomCode || generateRoomCode(),
    sevenRoundMatch: Boolean(overrides?.sevenRoundMatch),
    singleDeckDuel: Boolean(overrides?.singleDeckDuel),
    opponentType: overrides?.opponentType ?? 'bot',
  };
}

function createEmptyDuelPlayer(name: string, isBot: boolean): DuelPlayerState {
  return {
    name,
    isBot,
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
    hand: [],
    bankedJoker: null,
    selectedCardIds: [],
    includeBankedJoker: false,
    lastPlayedHand: null,
    bestHandPlayed: null,
    roundsCleared: 0,
    handsPlayedTotal: 0,
    jokersBankedTotal: 0,
    jokersDestroyedTotal: 0,
    sabotageCharges: 1,
    sabotagesSent: 0,
    sabotagesReceived: 0,
    pendingTargetPenalty: 0,
    pendingDiscardPenalty: 0,
    busted: false,
  };
}

function snapshotActivePlayer(state: GameState): DuelPlayerState {
  const existing = state.players?.[state.activePlayerIndex];
  return {
    name: existing?.name ?? (state.activePlayerIndex === 0 ? 'Player 1' : 'Player 2'),
    isBot: existing?.isBot ?? false,
    roundScore: state.roundScore,
    totalScore: state.totalScore,
    excessPoints: state.excessPoints,
    inventory: { ...state.inventory },
    extraCardActive: state.extraCardActive,
    extraDiscardActive: state.extraDiscardActive,
    extraHandActive: state.extraHandActive,
    doubleScoreArmed: state.doubleScoreArmed,
    shieldSavedThisRound: state.shieldSavedThisRound,
    playsLeft: state.playsLeft,
    discardsLeft: state.discardsLeft,
    hand: [...state.hand],
    bankedJoker: state.bankedJoker,
    selectedCardIds: [...state.selectedCardIds],
    includeBankedJoker: state.includeBankedJoker,
    lastPlayedHand: state.lastPlayedHand,
    bestHandPlayed: state.bestHandPlayed ? { ...state.bestHandPlayed } : null,
    roundsCleared: state.roundsCleared,
    handsPlayedTotal: state.handsPlayedTotal,
    jokersBankedTotal: state.jokersBankedTotal,
    jokersDestroyedTotal: state.jokersDestroyedTotal,
    sabotageCharges: state.sabotageCharges,
    sabotagesSent: state.sabotagesSent,
    sabotagesReceived: state.sabotagesReceived,
    pendingTargetPenalty: state.pendingSabotageTargetPenalty,
    pendingDiscardPenalty: state.pendingSabotageDiscardPenalty,
    busted: existing?.busted ?? false,
  };
}

function loadPlayerIntoState(state: GameState, index: 0 | 1, player: DuelPlayerState): GameState {
  return {
    ...state,
    activePlayerIndex: index,
    roundScore: player.roundScore,
    totalScore: player.totalScore,
    excessPoints: player.excessPoints,
    inventory: { ...player.inventory },
    extraCardActive: player.extraCardActive,
    extraDiscardActive: player.extraDiscardActive,
    extraHandActive: player.extraHandActive,
    doubleScoreArmed: player.doubleScoreArmed,
    shieldSavedThisRound: player.shieldSavedThisRound,
    playsLeft: player.playsLeft,
    discardsLeft: player.discardsLeft,
    hand: [...player.hand],
    bankedJoker: player.bankedJoker,
    selectedCardIds: [...player.selectedCardIds],
    includeBankedJoker: player.includeBankedJoker,
    lastPlayedHand: player.lastPlayedHand,
    bestHandPlayed: player.bestHandPlayed ? { ...player.bestHandPlayed } : null,
    roundsCleared: player.roundsCleared,
    handsPlayedTotal: player.handsPlayedTotal,
    jokersBankedTotal: player.jokersBankedTotal,
    jokersDestroyedTotal: player.jokersDestroyedTotal,
    sabotageCharges: player.sabotageCharges,
    sabotagesSent: player.sabotagesSent,
    sabotagesReceived: player.sabotagesReceived,
    pendingSabotageTargetPenalty: player.pendingTargetPenalty,
    pendingSabotageDiscardPenalty: player.pendingDiscardPenalty,
  };
}

export function createInitialTitleState(configOverrides?: Partial<MatchConfig>): GameState {
  const config = createDefaultMatchConfig(configOverrides);
  const maxRounds = config.sevenRoundMatch ? SEVEN_ROUND_LIMIT : null;
  const players: [DuelPlayerState, DuelPlayerState] | null = config.singleDeckDuel
    ? [
        createEmptyDuelPlayer('Player 1', false),
        createEmptyDuelPlayer(
          config.opponentType === 'bot' ? 'Rival Bot' : 'Player 2',
          config.opponentType === 'bot'
        ),
      ]
    : null;

  return {
    phase: 'title',
    round: 1,
    roundTarget: BASE_ROUND_TARGET,
    roundScore: 0,
    totalScore: 0,
    excessPoints: 0,
    config,
    maxRounds,
    outcome: null,
    activePlayerIndex: 0,
    players,
    sabotageCharges: config.singleDeckDuel ? 1 : 0,
    sabotagesSent: 0,
    sabotagesReceived: 0,
    pendingSabotageTargetPenalty: 0,
    pendingSabotageDiscardPenalty: 0,
    lastSabotage: null,
    roundHistory: [],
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

export function startNewRun(
  rng: Rng = Math.random,
  configOverrides?: Partial<MatchConfig>
): {
  state: GameState;
  drawnCardIds: string[];
  jokerEvents: TableEvent['kind'][];
} {
  const base = createInitialTitleState(configOverrides);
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

function upsertRoundHistory(
  history: RoundScoreRecord[],
  round: number,
  target: number,
  playerIndex: 0 | 1,
  score: number,
  cleared: boolean
): RoundScoreRecord[] {
  const next = [...history];
  const idx = next.findIndex((r) => r.round === round);
  if (idx === -1) {
    next.push({
      round,
      target,
      player1Score: playerIndex === 0 ? score : 0,
      player2Score: playerIndex === 1 ? score : undefined,
      cleared,
    });
  } else {
    const existing = next[idx];
    next[idx] = {
      ...existing,
      target: Math.max(existing.target, target),
      player1Score: playerIndex === 0 ? score : existing.player1Score,
      player2Score: playerIndex === 1 ? score : existing.player2Score,
      cleared: playerIndex === 0 ? cleared : existing.cleared && cleared,
    };
  }
  return next;
}

export function determineDuelOutcome(p1: DuelPlayerState, p2: DuelPlayerState): GameState['outcome'] {
  if (p1.busted && !p2.busted) return 'duel_loss';
  if (!p1.busted && p2.busted) return 'duel_win';
  if (p1.totalScore > p2.totalScore) return 'duel_win';
  if (p2.totalScore > p1.totalScore) return 'duel_loss';
  if (p1.roundsCleared > p2.roundsCleared) return 'duel_win';
  if (p2.roundsCleared > p1.roundsCleared) return 'duel_loss';
  const p1Best = p1.bestHandPlayed?.points ?? 0;
  const p2Best = p2.bestHandPlayed?.points ?? 0;
  if (p1Best > p2Best) return 'duel_win';
  if (p2Best > p1Best) return 'duel_loss';
  return 'duel_draw';
}

export function resolveEndOfRound(inputState: GameState): GameState {
  let state: GameState = {
    ...inputState,
    inventory: { ...inputState.inventory },
    players: inputState.players
      ? [{ ...inputState.players[0] }, { ...inputState.players[1] }]
      : null,
    roundHistory: [...inputState.roundHistory],
    // Leaving Double Score armed without playing a hand preserves it disarmed in inventory.
    doubleScoreArmed: false,
    // One-round boosts expire when the round ends.
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
    selectedCardIds: [],
    includeBankedJoker: false,
  };

  let clearedRound = false;
  let busted = false;

  if (state.roundScore >= state.roundTarget) {
    const excess = Math.max(0, state.roundScore - state.roundTarget);
    clearedRound = true;
    state.excessPoints = excess;
    state.roundsCleared += 1;
    state.shieldSavedThisRound = false;
    if (state.players && excess >= 25 && state.sabotageCharges < 3) {
      state.sabotageCharges += 1;
    }
    state.lastEvent = nextEvent(
      state,
      'round_cleared',
      `Round ${state.round} cleared`,
      excess > 0
        ? `You earned ${excess} excess points for the Bonus Shoppe.`
        : 'Target met exactly. No excess points this round.'
    );
  } else if (state.inventory.shield) {
    state.inventory.shield = false;
    clearedRound = true;
    state.excessPoints = 0;
    state.roundsCleared += 1;
    state.shieldSavedThisRound = true;
    state.lastEvent = nextEvent(
      state,
      'shield_saved',
      'Shield saved your run',
      `Target missed by ${state.roundTarget - state.roundScore}. Shield broke to advance.`
    );
  } else {
    busted = true;
    state.excessPoints = 0;
  }

  state.roundHistory = upsertRoundHistory(
    state.roundHistory,
    state.round,
    state.roundTarget,
    state.activePlayerIndex,
    state.roundScore,
    clearedRound
  );

  // Solo mode (Endless or 7-Round Match)
  if (!state.players) {
    if (busted) {
      state.phase = 'gameover';
      state.outcome = 'bust';
      return state;
    }
    if (state.maxRounds !== null && state.round >= state.maxRounds) {
      state.phase = 'gameover';
      state.outcome = 'victory';
      state.lastEvent = nextEvent(
        state,
        'round_cleared',
        '7-Round Match Complete!',
        `Cleared all ${state.maxRounds} rounds with ${state.totalScore} total points.`
      );
      return state;
    }
    state.phase = 'shop';
    return state;
  }

  // Single-Deck 2-Player Duel mode
  const snap = snapshotActivePlayer(state);
  snap.busted = busted;
  const players: [DuelPlayerState, DuelPlayerState] = [
    state.activePlayerIndex === 0 ? snap : { ...state.players[0] },
    state.activePlayerIndex === 1 ? snap : { ...state.players[1] },
  ];
  state.players = players;

  if (state.activePlayerIndex === 0) {
    // Player 1 finished Round R; move to Player 2's turn on the SAME remaining shared deck
    state.phase = 'handoff';
    return state;
  }

  // Player 2 finished Round R — check end-of-duel conditions
  const matchLimitReached = state.maxRounds !== null && state.round >= state.maxRounds;
  if (matchLimitReached || players[0].busted || players[1].busted) {
    state = loadPlayerIntoState(state, 0, players[0]);
    state.players = players;
    state.roundTarget = getRoundTarget(state.round);
    state.phase = 'gameover';
    state.outcome = determineDuelOutcome(players[0], players[1]);
    return state;
  }

  // Continue Duel: Player 1 visits Bonus Shoppe before next round
  state = loadPlayerIntoState(state, 0, players[0]);
  state.players = players;
  state.roundTarget = getRoundTarget(state.round);
  state.phase = 'shop';
  return state;
}

/**
 * Applies a Sabotage charge against the opponent in Single-Deck 2-Player Duel.
 * Returns null if not in duel mode or out of charges.
 */
export function applySabotage(
  inputState: GameState,
  kind: SabotageKind = 'target_tax'
): { state: GameState; notice: SabotageNotice } | null {
  if (!inputState.players || inputState.sabotageCharges <= 0) return null;
  if (inputState.phase !== 'playing') return null;

  const senderIdx = inputState.activePlayerIndex;
  const targetIdx: 0 | 1 = senderIdx === 0 ? 1 : 0;
  const senderName = inputState.players[senderIdx].name;
  const targetName = inputState.players[targetIdx].name;

  const players: [DuelPlayerState, DuelPlayerState] = [
    { ...inputState.players[0] },
    { ...inputState.players[1] },
  ];

  const effectLabel =
    kind === 'target_tax'
      ? `+${SABOTAGE_TARGET_PENALTY} Target`
      : `−${SABOTAGE_DISCARD_PENALTY} Discard`;
  const detail =
    kind === 'target_tax'
      ? `${senderName} raised ${targetName}'s next round target by +${SABOTAGE_TARGET_PENALTY}.`
      : `${senderName} stripped ${SABOTAGE_DISCARD_PENALTY} discard from ${targetName}'s next turn.`;

  if (kind === 'target_tax') {
    players[targetIdx].pendingTargetPenalty += SABOTAGE_TARGET_PENALTY;
  } else {
    players[targetIdx].pendingDiscardPenalty = Math.min(
      BASE_DISCARDS - 1,
      players[targetIdx].pendingDiscardPenalty + SABOTAGE_DISCARD_PENALTY
    );
  }

  players[senderIdx].sabotageCharges -= 1;
  players[senderIdx].sabotagesSent += 1;
  players[targetIdx].sabotagesReceived += 1;

  const state: GameState = {
    ...inputState,
    players,
    sabotageCharges: players[senderIdx].sabotageCharges,
    sabotagesSent: players[senderIdx].sabotagesSent,
    eventCounter: inputState.eventCounter + 1,
  };

  const notice: SabotageNotice = {
    id: state.eventCounter,
    kind,
    sender: senderName,
    target: targetName,
    effectLabel,
    detail,
    incoming: players[targetIdx].isBot === false && players[senderIdx].isBot === true,
  };

  state.lastSabotage = notice;
  state.lastEvent = {
    id: state.eventCounter,
    kind: 'sabotage_applied',
    title: 'Sabotage Applied',
    detail,
  };

  return { state, notice };
}

/**
 * Transitions from the Duel handoff state into Player 2's turn using the SAME shared deck.
 */
export function startPlayer2Turn(
  inputState: GameState,
  rng: Rng = Math.random
): {
  state: GameState;
  drawnCardIds: string[];
  jokerEvents: TableEvent['kind'][];
} {
  if (!inputState.players) {
    return { state: inputState, drawnCardIds: [], jokerEvents: [] };
  }
  const p2 = { ...inputState.players[1] };
  const targetPenalty = p2.pendingTargetPenalty;
  const discardPenalty = p2.pendingDiscardPenalty;
  p2.pendingTargetPenalty = 0;
  p2.pendingDiscardPenalty = 0;
  p2.roundScore = 0;
  p2.excessPoints = 0;
  p2.playsLeft = BASE_PLAYS;
  p2.discardsLeft = Math.max(1, BASE_DISCARDS - discardPenalty);
  p2.extraCardActive = false;
  p2.extraDiscardActive = false;
  p2.extraHandActive = false;
  p2.doubleScoreArmed = false;
  p2.shieldSavedThisRound = false;
  p2.hand = [];
  p2.selectedCardIds = [];
  p2.includeBankedJoker = false;

  const players: [DuelPlayerState, DuelPlayerState] = [{ ...inputState.players[0] }, p2];
  const base = loadPlayerIntoState(
    {
      ...inputState,
      players,
      phase: 'playing',
      roundTarget: getRoundTarget(inputState.round) + targetPenalty,
      lastEvent: null,
    },
    1,
    p2
  );

  // Draws from the remaining shared deck (reshuffling discardPile only when empty)
  return drawToHandSize(base, rng);
}

/** Picks the best 5-card (or smaller) subset from a hand to maximize poker score. */
function findBestPlayIndices(hand: Card[]): number[] {
  const n = hand.length;
  if (n === 0) return [];
  if (n <= MAX_SELECTED_CARDS) return hand.map((_, i) => i);

  let bestIndices = [0, 1, 2, 3, 4];
  let bestScore = -1;
  let bestTie = -1;

  for (let a = 0; a < n - 4; a += 1) {
    for (let b = a + 1; b < n - 3; b += 1) {
      for (let c = b + 1; c < n - 2; c += 1) {
        for (let d = c + 1; d < n - 1; d += 1) {
          for (let e = d + 1; e < n; e += 1) {
            const evalRes = evaluatePokerHand([hand[a], hand[b], hand[c], hand[d], hand[e]]);
            if (!evalRes) continue;
            if (
              evalRes.points > bestScore ||
              (evalRes.points === bestScore && evalRes.tieBreaker > bestTie)
            ) {
              bestScore = evalRes.points;
              bestTie = evalRes.tieBreaker;
              bestIndices = [a, b, c, d, e];
            }
          }
        }
      }
    }
  }
  return bestIndices;
}

/**
 * Plays out Rival Bot's entire round on the shared Single-Deck 2-Player Duel deck.
 * Optionally fires a Sabotage against Player 1 when it holds a charge.
 */
export function runBotDuelRound(
  inputState: GameState,
  rng: Rng = Math.random
): { state: GameState; sabotageNotice: SabotageNotice | null } {
  let { state } = startPlayer2Turn(inputState, rng);
  let sabotageNotice: SabotageNotice | null = null;

  const p1AlreadyBusted = Boolean(state.players?.[0].busted);
  const isFinalRound = state.maxRounds !== null && state.round >= state.maxRounds;

  // Bot uses a sabotage charge tactically when another round is expected (75% chance)
  if (!p1AlreadyBusted && !isFinalRound && state.sabotageCharges > 0 && rng() < 0.75) {
    const sabKind: SabotageKind = rng() < 0.55 ? 'target_tax' : 'discard_snatch';
    const sabRes = applySabotage(state, sabKind);
    if (sabRes) {
      state = sabRes.state;
      sabotageNotice = sabRes.notice;
    }
  }

  let safety = 0;
  while (state.phase === 'playing' && state.activePlayerIndex === 1 && state.playsLeft > 0 && safety < 5) {
    safety += 1;
    const indices = findBestPlayIndices(state.hand);
    if (indices.length === 0) break;
    state = {
      ...state,
      selectedCardIds: indices.map((i) => state.hand[i].id),
      includeBankedJoker: Boolean(state.bankedJoker && indices.length < MAX_SELECTED_CARDS),
    };
    const res = applyPlayHand(state, rng);
    if (!res) break;
    state = res.state;
  }

  return { state, sabotageNotice };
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
    players: inputState.players
      ? [{ ...inputState.players[0] }, { ...inputState.players[1] }]
      : null,
  };

  if (state.players && state.activePlayerIndex === 0) {
    state.players[0] = snapshotActivePlayer(state);
  }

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
  const p1Joker = inputState.bankedJoker ? inputState.bankedJoker.jokerIndex : null;
  const p2Joker = inputState.players?.[1]?.bankedJoker?.jokerIndex ?? null;

  let freshDeck = createDeck(p1Joker);
  if (p2Joker && p2Joker !== p1Joker) {
    freshDeck = freshDeck.filter((c) => !(c.isJoker && c.jokerIndex === p2Joker));
  }
  freshDeck = shuffleCards(freshDeck, rng);

  const p1TargetPenalty = inputState.players
    ? inputState.players[0].pendingTargetPenalty
    : inputState.pendingSabotageTargetPenalty;
  const p1DiscardPenalty = inputState.players
    ? inputState.players[0].pendingDiscardPenalty
    : inputState.pendingSabotageDiscardPenalty;

  const nextPlayers: [DuelPlayerState, DuelPlayerState] | null = inputState.players
    ? [
        {
          ...inputState.players[0],
          inventory: { ...inputState.inventory },
          excessPoints: 0,
          roundScore: 0,
          playsLeft: BASE_PLAYS,
          discardsLeft: Math.max(1, BASE_DISCARDS - p1DiscardPenalty),
          pendingTargetPenalty: 0,
          pendingDiscardPenalty: 0,
          extraCardActive: false,
          extraDiscardActive: false,
          extraHandActive: false,
          doubleScoreArmed: false,
          shieldSavedThisRound: false,
          hand: [],
          selectedCardIds: [],
          includeBankedJoker: false,
        },
        { ...inputState.players[1] },
      ]
    : null;

  const base: GameState = {
    ...inputState,
    phase: 'playing',
    activePlayerIndex: 0,
    players: nextPlayers,
    round: nextRound,
    roundTarget: getRoundTarget(nextRound) + p1TargetPenalty,
    roundScore: 0,
    // Unspent excess points expire between rounds
    excessPoints: 0,
    pendingSabotageTargetPenalty: 0,
    pendingSabotageDiscardPenalty: 0,
    // Held unactivated inventory persists across rounds; one-round boosts start inactive.
    inventory: { ...inputState.inventory },
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
    doubleScoreArmed: false,
    shieldSavedThisRound: false,
    playsLeft: BASE_PLAYS,
    discardsLeft: Math.max(1, BASE_DISCARDS - p1DiscardPenalty),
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
