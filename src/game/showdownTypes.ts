import { Card, Inventory, JokerCard, ShopItemId } from './types';

export type ShowdownPhase =
  | 'LOBBY'
  | 'BOSS_SELECT'
  | 'PLAYING'
  | 'SHOP'
  | 'GAME_OVER';

export type BotDifficulty = 'relaxed' | 'balanced' | 'sharp';

export type BossModifierId =
  | 'hearts_tax'
  | 'short_hand'
  | 'tight_discards'
  | 'high_stakes'
  | 'no_pair_padding'
  | 'wild_drought'
  | 'double_step'
  | 'two_plays';

export interface BossModifierDefinition {
  id: BossModifierId;
  name: string;
  tagline: string;
  effectLabel: string;
  severity: 'moderate' | 'harsh' | 'wild';
}

export const BOSS_MODIFIERS: readonly BossModifierDefinition[] = [
  {
    id: 'hearts_tax',
    name: 'Broken Hearts',
    tagline: 'Hands containing any Heart score −10 pts this round (min 0).',
    effectLabel: 'Hearts −10 pts',
    severity: 'moderate',
  },
  {
    id: 'short_hand',
    name: 'Pinched Deal',
    tagline: 'Every player draws 1 fewer card (7-card hand) this round.',
    effectLabel: '−1 Hand Size',
    severity: 'moderate',
  },
  {
    id: 'tight_discards',
    name: 'No Redraws',
    tagline: 'Everyone starts this round with 2 discards instead of 3.',
    effectLabel: '−1 Discard',
    severity: 'moderate',
  },
  {
    id: 'high_stakes',
    name: 'High Stakes',
    tagline: 'Target is +25 higher, but surviving awards +15 bonus excess points.',
    effectLabel: '+25 Target · +15 Excess',
    severity: 'harsh',
  },
  {
    id: 'no_pair_padding',
    name: 'Cold Pairs',
    tagline: 'Single Pair hands score only 5 pts instead of 10 this round.',
    effectLabel: 'Pair = 5 pts',
    severity: 'moderate',
  },
  {
    id: 'wild_drought',
    name: 'Wild Drought',
    tagline: 'Unbanked Jokers are pulled out of every deck for this round.',
    effectLabel: 'No Deck Jokers',
    severity: 'harsh',
  },
  {
    id: 'double_step',
    name: 'House Rake',
    tagline: 'All played hands lose 5 pts (min 5). Chase stronger combos.',
    effectLabel: 'All Hands −5 pts',
    severity: 'harsh',
  },
  {
    id: 'two_plays',
    name: 'Blitz Round',
    tagline: 'Only 2 plays this round, but every played hand earns +15 bonus pts.',
    effectLabel: '2 Plays · +15/Hand',
    severity: 'wild',
  },
] as const;

export const BOSS_MODIFIER_MAP: Record<BossModifierId, BossModifierDefinition> =
  BOSS_MODIFIERS.reduce(
    (acc, boss) => {
      acc[boss.id] = boss;
      return acc;
    },
    {} as Record<BossModifierId, BossModifierDefinition>
  );

export type SabotageTokenId =
  | 'shrink_hand'
  | 'freeze_discard'
  | 'tax_target'
  | 'joker_jam';

export type SabotagePickToken = SabotageTokenId | 'skip';

export interface SabotageTokenDefinition {
  id: SabotageTokenId;
  name: string;
  description: string;
  effectLabel: string;
}

export const SABOTAGE_TOKENS: readonly SabotageTokenDefinition[] = [
  {
    id: 'shrink_hand',
    name: 'Pinch',
    description: 'Target draws 1 fewer card next round.',
    effectLabel: '−1 Hand Size',
  },
  {
    id: 'freeze_discard',
    name: 'Dry Spell',
    description: 'Target starts next round with 1 fewer discard.',
    effectLabel: '−1 Discard',
  },
  {
    id: 'tax_target',
    name: 'House Tax',
    description: 'Raises target’s round goal by +15 points next round.',
    effectLabel: '+15 Target',
  },
  {
    id: 'joker_jam',
    name: 'Static',
    description: 'Drains −10 pts from target’s first played hand next round.',
    effectLabel: '−10 First Hand',
  },
] as const;

export const SABOTAGE_TOKEN_MAP: Record<SabotageTokenId, SabotageTokenDefinition> =
  SABOTAGE_TOKENS.reduce(
    (acc, token) => {
      acc[token.id] = token;
      return acc;
    },
    {} as Record<SabotageTokenId, SabotageTokenDefinition>
  );

export interface AppliedSabotage {
  tokenId: SabotageTokenId;
  fromPlayerId: string;
  fromName: string;
}

export interface ShowdownPlayedHand {
  round: number;
  label: string;
  points: number;
  basePoints: number;
  doubled: boolean;
  usedJoker: boolean;
  cards: Card[];
  wildAsLabel: string | null;
  modifiersApplied: string[];
  playedAt: string;
}

export interface ShowdownRoomSettings {
  maxPlayers: number;
  startingRound: number;
  botSpeedMs: number;
  maxRounds?: number | null;
}

export interface ShowdownRoom {
  id: string;
  code: string;
  hostUserId: string;
  phase: ShowdownPhase;
  round: number;
  roundTarget: number;
  activeBossId: BossModifierId | null;
  bossOptions: BossModifierId[];
  bossSelectorPlayerId: string | null;
  shopDraftOrder: string[];
  shopDraftIndex: number;
  shopDraftComplete: boolean;
  winnerPlayerId: string | null;
  settings: ShowdownRoomSettings;
  createdAt: string;
  updatedAt: string;
}

export type PlayerStatus = 'active' | 'eliminated' | 'left';

export interface ShowdownPlayer {
  id: string;
  roomId: string;
  userId: string | null;
  displayName: string;
  isBot: boolean;
  botDifficulty: BotDifficulty;
  seatIndex: number;
  isHost: boolean;
  status: PlayerStatus;
  roundScore: number;
  totalScore: number;
  excessPoints: number;
  playsLeft: number;
  discardsLeft: number;
  handCount: number;
  bankedJoker: JokerCard | null;
  lastPlayedHand: ShowdownPlayedHand | null;
  playedHandsThisRound: ShowdownPlayedHand[];
  inventory: Inventory;
  activeEffects: AppliedSabotage[];
  pendingSabotages: AppliedSabotage[];
  sabotageTargetedCountThisShop: number;
  sabotageTargetedByName: string | null;
  sabotagePickedThisShop: boolean;
  sabotagesSentTotal: number;
  sabotagesReceivedTotal: number;
  shopReady: boolean;
  roundDone: boolean;
  shieldSavedThisRound: boolean;
  extraCardActive: boolean;
  extraDiscardActive: boolean;
  extraHandActive: boolean;
  doubleScoreArmed: boolean;
  eliminatedRound: number | null;
  bestHandLabel: string | null;
  bestHandPoints: number;
}

export interface ShowdownPrivateHand {
  playerId: string;
  roomId: string;
  userId: string | null;
  round: number;
  deck: Card[];
  hand: Card[];
  discardPile: Card[];
}

export interface ShowdownSabotageDraft {
  id: string;
  roomId: string;
  round: number;
  attackerPlayerId: string;
  targetPlayerId: string | null;
  tokenId: SabotagePickToken;
  createdAt: string;
}

export interface ShowdownEvent {
  id: number;
  roomId: string;
  round: number;
  eventType: string;
  actorPlayerId: string | null;
  payload: Record<string, unknown>;
  createdAt: string;
}

export type ShowdownBackendMode = 'supabase' | 'local';

export const MAX_SHOWDOWN_PLAYERS = 4;
export const MIN_SHOWDOWN_PLAYERS = 2;
export const MAX_SABOTAGE_PER_TARGET_PER_SHOP = 1;
export const BOSS_ROUND_INTERVAL = 3;
export const HIGH_STAKES_TARGET_BONUS = 25;
export const HIGH_STAKES_EXCESS_BONUS = 15;
export const TAX_TARGET_AMOUNT = 15;
export const STATIC_FIRST_HAND_PENALTY = 10;

export const BOT_ROSTER: readonly { name: string; defaultDifficulty: BotDifficulty }[] = [
  { name: 'Vega CPU', defaultDifficulty: 'balanced' },
  { name: 'Kestrel CPU', defaultDifficulty: 'sharp' },
  { name: 'Milo CPU', defaultDifficulty: 'relaxed' },
  { name: 'Sable CPU', defaultDifficulty: 'balanced' },
  { name: 'Pip CPU', defaultDifficulty: 'relaxed' },
  { name: 'Rook CPU', defaultDifficulty: 'sharp' },
] as const;

export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // readable uppercase letters (no I/O confusion? Wait: spec says 4-letter uppercase codes; all A-Z accepted!)

export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 4; i += 1) {
    const idx = Math.floor(rng() * ROOM_CODE_ALPHABET.length);
    code += ROOM_CODE_ALPHABET[idx];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
}

export function isValidRoomCode(code: string): boolean {
  return /^[A-Z]{4}$/.test(code);
}

export function formatShopItemShort(itemId: ShopItemId): string {
  switch (itemId) {
    case 'extra_card':
      return 'Extra Card';
    case 'extra_discard':
      return 'Extra Discard';
    case 'pocket_points':
      return 'Pocket Points';
    case 'extra_hand':
      return 'Extra Hand';
    case 'double_score':
      return 'Double Score';
    case 'shield':
      return 'Shield';
  }
}
