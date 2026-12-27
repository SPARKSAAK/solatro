export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';

/** 2..14 where 11=J, 12=Q, 13=K, 14=A */
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface StandardCard {
  id: string;
  isJoker: false;
  suit: Suit;
  rank: Rank;
}

export interface JokerCard {
  id: string;
  isJoker: true;
  jokerIndex: 1 | 2;
}

export type Card = StandardCard | JokerCard;

export type PokerHandRank =
  | 'high_card'
  | 'pair'
  | 'two_pair'
  | 'three_of_a_kind'
  | 'straight'
  | 'flush'
  | 'full_house'
  | 'four_of_a_kind'
  | 'straight_flush'
  | 'royal_flush';

export interface HandTableEntry {
  rank: PokerHandRank;
  label: string;
  points: number;
  strength: number;
  shortRule: string;
}

/** Exact scoring table from Solo Solatro rules, ordered highest to lowest for display. */
export const HAND_SCORING_TABLE: readonly HandTableEntry[] = [
  { rank: 'royal_flush', label: 'Royal Flush', points: 150, strength: 10, shortRule: 'A-K-Q-J-10 of one suit' },
  { rank: 'straight_flush', label: 'Straight Flush', points: 125, strength: 9, shortRule: 'Five in sequence, one suit' },
  { rank: 'four_of_a_kind', label: 'Four of a Kind', points: 100, strength: 8, shortRule: 'Four cards of same rank' },
  { rank: 'full_house', label: 'Full House', points: 60, strength: 7, shortRule: 'Three of a kind plus a pair' },
  { rank: 'flush', label: 'Flush', points: 50, strength: 6, shortRule: 'Five cards of the same suit' },
  { rank: 'straight', label: 'Straight', points: 40, strength: 5, shortRule: 'Five in sequence (A-2-3-4-5 counts)' },
  { rank: 'three_of_a_kind', label: 'Three of a Kind', points: 30, strength: 4, shortRule: 'Three cards of same rank' },
  { rank: 'two_pair', label: 'Two Pair', points: 20, strength: 3, shortRule: 'Two distinct pairs' },
  { rank: 'pair', label: 'Pair', points: 10, strength: 2, shortRule: 'Two cards of same rank' },
  { rank: 'high_card', label: 'High Card', points: 5, strength: 1, shortRule: 'Highest single card' },
] as const;

export const HAND_SCORING_MAP: Record<PokerHandRank, HandTableEntry> = HAND_SCORING_TABLE.reduce(
  (acc, entry) => {
    acc[entry.rank] = entry;
    return acc;
  },
  {} as Record<PokerHandRank, HandTableEntry>
);

export interface WildAssignment {
  cardId: string;
  rank: Rank;
  suit: Suit;
}

export interface EvaluatedHand {
  rank: PokerHandRank;
  label: string;
  points: number;
  strength: number;
  tieBreaker: number;
  /** IDs of cards that directly form the evaluated hand (for subtle highlighting). */
  scoringCardIds: string[];
  /** Best rank/suit assigned to each Joker wildcard included in the evaluation. */
  wildAssignments: WildAssignment[];
}

export type ShopItemId =
  | 'extra_card'
  | 'extra_discard'
  | 'pocket_points'
  | 'extra_hand'
  | 'double_score'
  | 'shield';

export interface ShopItemDefinition {
  id: ShopItemId;
  name: string;
  cost: number;
  description: string;
  effectLabel: string;
}

/** Exact Bonus Shoppe catalog from Solo Solatro rules (max 1 owned per item). */
export const SHOP_ITEMS: readonly ShopItemDefinition[] = [
  {
    id: 'extra_card',
    name: 'Extra Card',
    cost: 10,
    description: 'Hold and activate during a round for +1 hand size for that round only.',
    effectLabel: '+1 Card · 1 Round',
  },
  {
    id: 'extra_discard',
    name: 'Extra Discard',
    cost: 25,
    description: 'Hold and activate during a round for +1 discard for that round only.',
    effectLabel: '+1 Discard · 1 Round',
  },
  {
    id: 'pocket_points',
    name: 'Pocket Points',
    cost: 50,
    description: 'Hold and activate during a round to immediately add +25 points to your score.',
    effectLabel: '+25 Points · 1 Use',
  },
  {
    id: 'extra_hand',
    name: 'Extra Hand',
    cost: 75,
    description: 'Hold and activate during a round for +1 play for that round only.',
    effectLabel: '+1 Play · 1 Round',
  },
  {
    id: 'double_score',
    name: 'Double Score',
    cost: 100,
    description: 'Hold and toggle on to double the score of one played hand, then consume it.',
    effectLabel: '2× Score · 1 Hand',
  },
  {
    id: 'shield',
    name: 'Shield',
    cost: 150,
    description: 'Persists across rounds until it breaks once to save you from a missed target.',
    effectLabel: 'Survive 1 Miss',
  },
] as const;

export const MAX_SELECTED_CARDS = 5;
export const BASE_HAND_SIZE = 8;
export const BASE_PLAYS = 3;
export const BASE_DISCARDS = 3;
export const BASE_ROUND_TARGET = 25;
export const TARGET_STEP = 25;
export const POCKET_POINTS_AMOUNT = 25;
export const SEVEN_ROUND_LIMIT = 7;
export const SABOTAGE_TARGET_PENALTY = 15;
export const SABOTAGE_DISCARD_PENALTY = 1;

export type Inventory = Record<ShopItemId, boolean>;

export type GamePhase = 'title' | 'playing' | 'shop' | 'handoff' | 'gameover';

export type SortMode = 'rank' | 'suit';

export type MatchOutcome = 'bust' | 'victory' | 'duel_win' | 'duel_loss' | 'duel_draw';

export type SabotageKind = 'target_tax' | 'discard_snatch';

export type DuelOpponentType = 'bot' | 'local';

export interface MatchConfig {
  roomName: string;
  roomCode: string;
  sevenRoundMatch: boolean;
  singleDeckDuel: boolean;
  opponentType: DuelOpponentType;
}

export interface SabotageNotice {
  id: number;
  kind: SabotageKind;
  sender: string;
  target: string;
  effectLabel: string;
  detail: string;
  /** True when aimed at the currently active human player. */
  incoming: boolean;
}

export interface RoundScoreRecord {
  round: number;
  player1Score: number;
  player2Score?: number;
  target: number;
  cleared: boolean;
}

export interface DuelPlayerState {
  name: string;
  isBot: boolean;
  roundScore: number;
  totalScore: number;
  excessPoints: number;
  inventory: Inventory;
  extraCardActive: boolean;
  extraDiscardActive: boolean;
  extraHandActive: boolean;
  doubleScoreArmed: boolean;
  shieldSavedThisRound: boolean;
  playsLeft: number;
  discardsLeft: number;
  hand: Card[];
  bankedJoker: JokerCard | null;
  selectedCardIds: string[];
  includeBankedJoker: boolean;
  lastPlayedHand: PlayedHandRecord | null;
  bestHandPlayed: { label: string; points: number; strength: number } | null;
  roundsCleared: number;
  handsPlayedTotal: number;
  jokersBankedTotal: number;
  jokersDestroyedTotal: number;
  sabotageCharges: number;
  sabotagesSent: number;
  sabotagesReceived: number;
  pendingTargetPenalty: number;
  pendingDiscardPenalty: number;
  busted: boolean;
}

export interface TableEvent {
  id: number;
  kind:
    | 'joker_banked'
    | 'joker_destroyed'
    | 'shield_saved'
    | 'round_cleared'
    | 'shop_purchase'
    | 'bonus_activated'
    | 'sabotage_applied';
  title: string;
  detail: string;
}

export interface PlayedHandRecord {
  round: number;
  label: string;
  points: number;
  doubled: boolean;
  usedJoker: boolean;
  cards: Card[];
}

export interface GameState {
  phase: GamePhase;
  round: number;
  roundTarget: number;
  roundScore: number;
  totalScore: number;
  excessPoints: number;

  // Room & Match configuration
  config: MatchConfig;
  maxRounds: number | null;
  outcome: MatchOutcome | null;
  activePlayerIndex: 0 | 1;
  players: [DuelPlayerState, DuelPlayerState] | null;
  sabotageCharges: number;
  sabotagesSent: number;
  sabotagesReceived: number;
  pendingSabotageTargetPenalty: number;
  pendingSabotageDiscardPenalty: number;
  lastSabotage: SabotageNotice | null;
  roundHistory: RoundScoreRecord[];

  // Single-instance holdable inventory (max 1 per item type)
  inventory: Inventory;

  // Current-round active one-round / one-hand bonuses
  extraCardActive: boolean;
  extraDiscardActive: boolean;
  extraHandActive: boolean;
  doubleScoreArmed: boolean;
  shieldSavedThisRound: boolean;

  // Round counters
  playsLeft: number;
  discardsLeft: number;

  // Cards
  deck: Card[];
  hand: Card[];
  discardPile: Card[];
  bankedJoker: JokerCard | null;
  selectedCardIds: string[];
  includeBankedJoker: boolean;
  sortMode: SortMode;

  // Feedback & telemetry for UI summary
  lastEvent: TableEvent | null;
  lastPlayedHand: PlayedHandRecord | null;
  bestHandPlayed: { label: string; points: number; strength: number } | null;
  roundsCleared: number;
  handsPlayedTotal: number;
  jokersBankedTotal: number;
  jokersDestroyedTotal: number;
  eventCounter: number;
}

export interface BestStats {
  bestRound: number;
  bestTotalScore: number;
  bestHandLabel: string;
  bestHandPoints: number;
}

export const SUIT_SYMBOL: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

export const SUIT_LABEL: Record<Suit, string> = {
  spades: 'Spades',
  hearts: 'Hearts',
  diamonds: 'Diamonds',
  clubs: 'Clubs',
};

export const RANK_LABEL: Record<Rank, string> = {
  2: '2',
  3: '3',
  4: '4',
  5: '5',
  6: '6',
  7: '7',
  8: '8',
  9: '9',
  10: '10',
  11: 'J',
  12: 'Q',
  13: 'K',
  14: 'A',
};

export const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'] as const;
export const RANKS: readonly Rank[] = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14] as const;

export function isRedSuit(suit: Suit): boolean {
  return suit === 'hearts' || suit === 'diamonds';
}

export function formatCardShort(card: Card): string {
  if (card.isJoker) return 'Joker';
  return `${RANK_LABEL[card.rank]}${SUIT_SYMBOL[card.suit]}`;
}

export function formatWildAssignment(assignment: WildAssignment): string {
  return `${RANK_LABEL[assignment.rank]}${SUIT_SYMBOL[assignment.suit]}`;
}
