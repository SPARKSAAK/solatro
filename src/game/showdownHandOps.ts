import { Rng, shuffleCards, sortHand } from './engine';
import { evaluatePokerHand } from './poker';
import {
  createShowdownDeck,
  getEffectiveRoundParams,
  resolveShowdownPlayerEndOfRound,
  scoreShowdownHand,
} from './showdownRules';
import {
  BossModifierId,
  ShowdownPlayedHand,
  ShowdownPlayer,
  ShowdownPrivateHand,
} from './showdownTypes';
import {
  Card,
  formatWildAssignment,
  MAX_SELECTED_CARDS,
  POCKET_POINTS_AMOUNT,
  ShopItemId,
  SortMode,
  TableEvent,
} from './types';

export interface ShowdownDrawResult {
  player: ShowdownPlayer;
  privateHand: ShowdownPrivateHand;
  drawnCardIds: string[];
  jokerEvents: Array<'joker_banked' | 'joker_destroyed'>;
}

export function drawShowdownCards(
  inputPlayer: ShowdownPlayer,
  inputPrivate: ShowdownPrivateHand,
  targetHandSize: number,
  sortMode: SortMode = 'rank',
  rng: Rng = Math.random
): ShowdownDrawResult {
  const player: ShowdownPlayer = {
    ...inputPlayer,
    inventory: { ...inputPlayer.inventory },
    activeEffects: [...inputPlayer.activeEffects],
    pendingSabotages: [...inputPlayer.pendingSabotages],
    playedHandsThisRound: [...inputPlayer.playedHandsThisRound],
  };

  let deck = [...inputPrivate.deck];
  let hand = [...inputPrivate.hand];
  let discardPile = [...inputPrivate.discardPile];
  const drawnCardIds: string[] = [];
  const jokerEvents: Array<'joker_banked' | 'joker_destroyed'> = [];
  let safety = 0;

  while (hand.length < targetHandSize && safety < 120) {
    safety += 1;
    if (deck.length === 0) {
      if (discardPile.length === 0) break;
      deck = shuffleCards(discardPile, rng);
      discardPile = [];
    }

    const card = deck.pop();
    if (!card) break;

    if (card.isJoker) {
      if (!player.bankedJoker) {
        player.bankedJoker = card;
        jokerEvents.push('joker_banked');
      } else {
        // Drawing a 2nd Joker while holding one destroys BOTH!
        player.bankedJoker = null;
        jokerEvents.push('joker_destroyed');
      }
      continue;
    }

    hand.push(card);
    drawnCardIds.push(card.id);
  }

  hand = sortHand(hand, sortMode);
  player.handCount = hand.length;

  return {
    player,
    privateHand: {
      ...inputPrivate,
      deck,
      hand,
      discardPile,
    },
    drawnCardIds,
    jokerEvents,
  };
}

let toastSeq = 0;
function nextToastId(): number {
  toastSeq += 1;
  return Date.now() * 1000 + (toastSeq % 1000);
}

export function dealFreshShowdownHand(
  inputPlayer: ShowdownPlayer,
  round: number,
  bossId: BossModifierId | null,
  sortMode: SortMode = 'rank',
  rng: Rng = Math.random
): ShowdownDrawResult {
  const params = getEffectiveRoundParams(round, bossId, inputPlayer.activeEffects);
  const deck = createShowdownDeck(inputPlayer.bankedJoker, bossId, rng);
  const freshPrivate: ShowdownPrivateHand = {
    playerId: inputPlayer.id,
    roomId: inputPlayer.roomId,
    userId: inputPlayer.userId,
    round,
    deck,
    hand: [],
    discardPile: [],
  };
  const resetPlayer: ShowdownPlayer = {
    ...inputPlayer,
    roundScore: 0,
    playsLeft: params.maxPlays,
    discardsLeft: params.maxDiscards,
    handCount: 0,
    lastPlayedHand: null,
    playedHandsThisRound: [],
    roundDone: false,
    shieldSavedThisRound: false,
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
    doubleScoreArmed: false,
  };
  return drawShowdownCards(resetPlayer, freshPrivate, params.handSize, sortMode, rng);
}

export function applyShowdownPlayHand(
  inputPlayer: ShowdownPlayer,
  inputPrivate: ShowdownPrivateHand,
  selectedCardIds: string[],
  includeBankedJoker: boolean,
  round: number,
  bossId: BossModifierId | null,
  sortMode: SortMode = 'rank',
  rng: Rng = Math.random
): {
  player: ShowdownPlayer;
  privateHand: ShowdownPrivateHand;
  playedHand: ShowdownPlayedHand;
  drawnCardIds: string[];
  jokerEvents: Array<'joker_banked' | 'joker_destroyed'>;
  roundEnded: boolean;
} | null {
  if (inputPlayer.status !== 'active' || inputPlayer.roundDone || inputPlayer.playsLeft <= 0) {
    return null;
  }

  const chosenCards: Card[] = selectedCardIds
    .map((id) => inputPrivate.hand.find((c) => c.id === id))
    .filter((c): c is Card => Boolean(c));

  const usedJoker = Boolean(includeBankedJoker && inputPlayer.bankedJoker);
  if (usedJoker && inputPlayer.bankedJoker) {
    chosenCards.push(inputPlayer.bankedJoker);
  }

  if (chosenCards.length === 0 || chosenCards.length > MAX_SELECTED_CARDS) return null;

  const evaluated = evaluatePokerHand(chosenCards);
  if (!evaluated) return null;

  const doubled = inputPlayer.inventory.double_score && inputPlayer.doubleScoreArmed;
  const isFirstHandOfRound = inputPlayer.playedHandsThisRound.length === 0;
  const breakdown = scoreShowdownHand(
    evaluated,
    chosenCards,
    doubled,
    bossId,
    inputPlayer.activeEffects,
    isFirstHandOfRound
  );

  const wildAsLabel = evaluated.wildAssignments[0]
    ? formatWildAssignment(evaluated.wildAssignments[0])
    : null;

  const playedHand: ShowdownPlayedHand = {
    round,
    label: evaluated.label,
    points: breakdown.finalPoints,
    basePoints: breakdown.basePoints,
    doubled,
    usedJoker,
    cards: chosenCards,
    wildAsLabel,
    modifiersApplied: breakdown.modifiersApplied,
    playedAt: new Date().toISOString(),
  };

  const selectedSet = new Set(selectedCardIds);
  const removedCards = inputPrivate.hand.filter((c) => selectedSet.has(c.id));
  const remainingHand = inputPrivate.hand.filter((c) => !selectedSet.has(c.id));

  let player: ShowdownPlayer = {
    ...inputPlayer,
    inventory: {
      ...inputPlayer.inventory,
      double_score: doubled ? false : inputPlayer.inventory.double_score,
    },
    doubleScoreArmed: false,
    roundScore: inputPlayer.roundScore + breakdown.finalPoints,
    totalScore: inputPlayer.totalScore + breakdown.finalPoints,
    playsLeft: inputPlayer.playsLeft - 1,
    bankedJoker: usedJoker ? null : inputPlayer.bankedJoker,
    lastPlayedHand: playedHand,
    playedHandsThisRound: [...inputPlayer.playedHandsThisRound, playedHand],
    bestHandLabel:
      breakdown.finalPoints >= inputPlayer.bestHandPoints
        ? evaluated.label
        : inputPlayer.bestHandLabel,
    bestHandPoints: Math.max(inputPlayer.bestHandPoints, breakdown.finalPoints),
  };

  let privateHand: ShowdownPrivateHand = {
    ...inputPrivate,
    hand: remainingHand,
    discardPile: [...inputPrivate.discardPile, ...removedCards],
  };

  let drawnCardIds: string[] = [];
  let jokerEvents: Array<'joker_banked' | 'joker_destroyed'> = [];
  let roundEnded = false;

  if (player.playsLeft <= 0) {
    player = resolveShowdownPlayerEndOfRound(player, round, bossId);
    player.handCount = privateHand.hand.length;
    roundEnded = true;
  } else {
    const params = getEffectiveRoundParams(
      round,
      bossId,
      player.activeEffects,
      player.extraCardActive,
      player.extraDiscardActive,
      player.extraHandActive
    );
    const drawRes = drawShowdownCards(player, privateHand, params.handSize, sortMode, rng);
    player = drawRes.player;
    privateHand = drawRes.privateHand;
    drawnCardIds = drawRes.drawnCardIds;
    jokerEvents = drawRes.jokerEvents;
  }

  return { player, privateHand, playedHand, drawnCardIds, jokerEvents, roundEnded };
}

export function applyShowdownDiscard(
  inputPlayer: ShowdownPlayer,
  inputPrivate: ShowdownPrivateHand,
  selectedCardIds: string[],
  round: number,
  bossId: BossModifierId | null,
  sortMode: SortMode = 'rank',
  rng: Rng = Math.random
): {
  player: ShowdownPlayer;
  privateHand: ShowdownPrivateHand;
  drawnCardIds: string[];
  jokerEvents: Array<'joker_banked' | 'joker_destroyed'>;
} | null {
  if (inputPlayer.status !== 'active' || inputPlayer.roundDone || inputPlayer.discardsLeft <= 0) {
    return null;
  }
  if (selectedCardIds.length === 0 || selectedCardIds.length > MAX_SELECTED_CARDS) {
    return null;
  }
  const selectedSet = new Set(selectedCardIds);
  const discardedCards = inputPrivate.hand.filter((c) => selectedSet.has(c.id));
  if (discardedCards.length === 0) return null;

  const basePlayer: ShowdownPlayer = {
    ...inputPlayer,
    discardsLeft: inputPlayer.discardsLeft - 1,
  };
  const basePrivate: ShowdownPrivateHand = {
    ...inputPrivate,
    hand: inputPrivate.hand.filter((c) => !selectedSet.has(c.id)),
  };
  const params = getEffectiveRoundParams(
    round,
    bossId,
    basePlayer.activeEffects,
    basePlayer.extraCardActive,
    basePlayer.extraDiscardActive,
    basePlayer.extraHandActive
  );
  const drawRes = drawShowdownCards(basePlayer, basePrivate, params.handSize, sortMode, rng);
  drawRes.privateHand.discardPile = [...drawRes.privateHand.discardPile, ...discardedCards];
  return drawRes;
}

export function applyShowdownActivateBonus(
  inputPlayer: ShowdownPlayer,
  inputPrivate: ShowdownPrivateHand,
  itemId: ShopItemId,
  round: number,
  bossId: BossModifierId | null,
  sortMode: SortMode = 'rank',
  rng: Rng = Math.random
): {
  player: ShowdownPlayer;
  privateHand: ShowdownPrivateHand;
  drawnCardIds: string[];
  jokerEvents: Array<'joker_banked' | 'joker_destroyed'>;
  toast: TableEvent;
} | null {
  if (inputPlayer.status !== 'active' || inputPlayer.roundDone) return null;
  if (!inputPlayer.inventory[itemId] || itemId === 'shield') return null;

  if (itemId === 'double_score') {
    const nextArmed = !inputPlayer.doubleScoreArmed;
    return {
      player: { ...inputPlayer, doubleScoreArmed: nextArmed },
      privateHand: inputPrivate,
      drawnCardIds: [],
      jokerEvents: [],
      toast: {
        id: nextToastId(),
        kind: 'bonus_activated',
        title: nextArmed ? 'Double Score armed' : 'Double Score disarmed',
        detail: nextArmed ? 'Your next hand scores 2× points.' : 'Saved for later.',
      },
    };
  }

  const nextPlayer: ShowdownPlayer = {
    ...inputPlayer,
    inventory: { ...inputPlayer.inventory, [itemId]: false },
  };

  if (itemId === 'extra_card') {
    nextPlayer.extraCardActive = true;
    const params = getEffectiveRoundParams(
      round,
      bossId,
      nextPlayer.activeEffects,
      true,
      nextPlayer.extraDiscardActive,
      nextPlayer.extraHandActive
    );
    const drawRes = drawShowdownCards(nextPlayer, inputPrivate, params.handSize, sortMode, rng);
    return {
      ...drawRes,
      toast: {
        id: nextToastId(),
        kind: 'bonus_activated',
        title: 'Extra Card activated',
        detail: '+1 hand size for the rest of this round.',
      },
    };
  }

  if (itemId === 'extra_discard') {
    nextPlayer.extraDiscardActive = true;
    nextPlayer.discardsLeft += 1;
    return {
      player: nextPlayer,
      privateHand: inputPrivate,
      drawnCardIds: [],
      jokerEvents: [],
      toast: {
        id: nextToastId(),
        kind: 'bonus_activated',
        title: 'Extra Discard activated',
        detail: '+1 discard added for this round.',
      },
    };
  }

  if (itemId === 'extra_hand') {
    nextPlayer.extraHandActive = true;
    nextPlayer.playsLeft += 1;
    return {
      player: nextPlayer,
      privateHand: inputPrivate,
      drawnCardIds: [],
      jokerEvents: [],
      toast: {
        id: nextToastId(),
        kind: 'bonus_activated',
        title: 'Extra Hand activated',
        detail: '+1 play added for this round.',
      },
    };
  }

  // pocket_points
  nextPlayer.roundScore += POCKET_POINTS_AMOUNT;
  nextPlayer.totalScore += POCKET_POINTS_AMOUNT;
  return {
    player: nextPlayer,
    privateHand: inputPrivate,
    drawnCardIds: [],
    jokerEvents: [],
    toast: {
      id: nextToastId(),
      kind: 'bonus_activated',
      title: 'Pocket Points activated',
      detail: `+${POCKET_POINTS_AMOUNT} points added to your score.`,
    },
  };
}
