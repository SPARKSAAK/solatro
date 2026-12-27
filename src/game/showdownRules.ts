import { createDeck, getRoundTarget, Rng, shuffleCards } from './engine';
import {
  AppliedSabotage,
  BOSS_MODIFIER_MAP,
  BOSS_MODIFIERS,
  BOSS_ROUND_INTERVAL,
  BossModifierId,
  HIGH_STAKES_EXCESS_BONUS,
  HIGH_STAKES_TARGET_BONUS,
  MAX_SABOTAGE_PER_TARGET_PER_SHOP,
  SABOTAGE_TOKEN_MAP,
  SabotagePickToken,
  ShowdownPhase,
  ShowdownPlayer,
  ShowdownRoom,
  STATIC_FIRST_HAND_PENALTY,
  TAX_TARGET_AMOUNT,
} from './showdownTypes';
import {
  BASE_DISCARDS,
  BASE_HAND_SIZE,
  BASE_PLAYS,
  Card,
  EvaluatedHand,
  JokerCard,
} from './types';

export function isBossRound(round: number): boolean {
  return round >= BOSS_ROUND_INTERVAL && round % BOSS_ROUND_INTERVAL === 0;
}

export function pickBossOptions(rng: Rng = Math.random): BossModifierId[] {
  const pool = shuffleCards(
    BOSS_MODIFIERS.map((b) => b.id),
    rng
  );
  return pool.slice(0, 3);
}

/**
 * Selects who chooses the Boss modifier for Rounds 3, 6, 9...
 * Catch-up agency: the lowest total-score active player chooses (tie-break: earliest seat).
 */
export function pickBossSelector(players: ShowdownPlayer[]): ShowdownPlayer | null {
  const active = players.filter((p) => p.status === 'active');
  if (active.length === 0) return null;
  active.sort((a, b) => {
    if (a.totalScore !== b.totalScore) return a.totalScore - b.totalScore;
    if (a.roundScore !== b.roundScore) return a.roundScore - b.roundScore;
    return a.seatIndex - b.seatIndex;
  });
  return active[0];
}

/**
 * Descending score draft order for Sabotage tokens in SHOP.
 * Leader picks FIRST, then 2nd place, then 3rd, etc.
 */
export function computeDescendingDraftOrder(players: ShowdownPlayer[]): string[] {
  return players
    .filter((p) => p.status === 'active')
    .sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      if (b.roundScore !== a.roundScore) return b.roundScore - a.roundScore;
      return a.seatIndex - b.seatIndex;
    })
    .map((p) => p.id);
}

export interface TargetEligibility {
  playerId: string;
  eligible: boolean;
  lockedReason: string | null;
}

/**
 * Evaluates which opponents are eligible to be targeted by `attackerId` in the current SHOP draft.
 * Strictly enforces the Anti-Dogpile Lock: no player may be targeted more than once per Shop.
 */
export function getSabotageTargetEligibility(
  players: ShowdownPlayer[],
  attackerId: string
): TargetEligibility[] {
  return players
    .filter((p) => p.status === 'active' && p.id !== attackerId)
    .map((target) => {
      if (target.sabotageTargetedCountThisShop >= MAX_SABOTAGE_PER_TARGET_PER_SHOP) {
        return {
          playerId: target.id,
          eligible: false,
          lockedReason: target.sabotageTargetedByName
            ? `Anti-dogpile lock · Already hit by ${target.sabotageTargetedByName}`
            : 'Anti-dogpile lock · Already targeted this shop',
        };
      }
      return {
        playerId: target.id,
        eligible: true,
        lockedReason: null,
      };
    });
}

export function getEligibleSabotageTargets(
  players: ShowdownPlayer[],
  attackerId: string
): ShowdownPlayer[] {
  const eligibility = getSabotageTargetEligibility(players, attackerId);
  const allowedIds = new Set(eligibility.filter((e) => e.eligible).map((e) => e.playerId));
  return players.filter((p) => allowedIds.has(p.id));
}

export interface SabotageValidationResult {
  valid: boolean;
  error: string | null;
}

/**
 * Pure validator mirroring public.submit_sabotage_pick Postgres RPC.
 */
export function validateSabotagePick(
  room: ShowdownRoom,
  players: ShowdownPlayer[],
  attackerPlayerId: string,
  tokenId: SabotagePickToken,
  targetPlayerId: string | null
): SabotageValidationResult {
  if (room.phase !== 'SHOP') {
    return { valid: false, error: 'Sabotage draft is only allowed during the Shop phase.' };
  }
  if (room.shopDraftComplete) {
    return { valid: false, error: 'Sabotage draft is already complete for this round.' };
  }
  const expectedId = room.shopDraftOrder[room.shopDraftIndex];
  if (!expectedId || expectedId !== attackerPlayerId) {
    return { valid: false, error: 'It is not this player’s turn to draft.' };
  }
  const attacker = players.find((p) => p.id === attackerPlayerId);
  if (!attacker || attacker.status !== 'active') {
    return { valid: false, error: 'Attacker is not active.' };
  }
  if (attacker.sabotagePickedThisShop) {
    return { valid: false, error: 'You already drafted a sabotage token this shop.' };
  }

  if (tokenId === 'skip') {
    return { valid: true, error: null };
  }

  if (!SABOTAGE_TOKEN_MAP[tokenId]) {
    return { valid: false, error: `Unknown sabotage token: ${tokenId}` };
  }
  if (!targetPlayerId) {
    return { valid: false, error: 'Select a target opponent for your sabotage token.' };
  }
  if (targetPlayerId === attackerPlayerId) {
    return { valid: false, error: 'You cannot sabotage yourself.' };
  }
  const target = players.find((p) => p.id === targetPlayerId);
  if (!target || target.status !== 'active') {
    return { valid: false, error: 'Target opponent is not active.' };
  }
  if (target.sabotageTargetedCountThisShop >= MAX_SABOTAGE_PER_TARGET_PER_SHOP) {
    return {
      valid: false,
      error: `Anti-dogpile lock: ${target.displayName} was already targeted this shop.`,
    };
  }
  return { valid: true, error: null };
}

export function applySabotagePickState(
  room: ShowdownRoom,
  players: ShowdownPlayer[],
  attackerPlayerId: string,
  tokenId: SabotagePickToken,
  targetPlayerId: string | null
): { room: ShowdownRoom; players: ShowdownPlayer[]; error: string | null } {
  const check = validateSabotagePick(room, players, attackerPlayerId, tokenId, targetPlayerId);
  if (!check.valid) {
    return { room, players, error: check.error };
  }

  const attacker = players.find((p) => p.id === attackerPlayerId)!;

  const updatedPlayers = players.map((p) => {
    if (p.id === attackerPlayerId) {
      return {
        ...p,
        sabotagePickedThisShop: true,
        sabotagesSentTotal:
          tokenId === 'skip' ? p.sabotagesSentTotal : p.sabotagesSentTotal + 1,
      };
    }
    if (tokenId !== 'skip' && targetPlayerId && p.id === targetPlayerId) {
      const applied: AppliedSabotage = {
        tokenId,
        fromPlayerId: attacker.id,
        fromName: attacker.displayName,
      };
      return {
        ...p,
        pendingSabotages: [...p.pendingSabotages, applied],
        sabotageTargetedCountThisShop: p.sabotageTargetedCountThisShop + 1,
        sabotageTargetedByName: attacker.displayName,
        sabotagesReceivedTotal: p.sabotagesReceivedTotal + 1,
      };
    }
    return p;
  });

  const nextIndex = room.shopDraftIndex + 1;
  const draftComplete = nextIndex >= room.shopDraftOrder.length;

  return {
    room: {
      ...room,
      shopDraftIndex: nextIndex,
      shopDraftComplete: draftComplete,
      updatedAt: new Date().toISOString(),
    },
    players: updatedPlayers,
    error: null,
  };
}

export interface EffectiveRoundParams {
  target: number;
  handSize: number;
  maxPlays: number;
  maxDiscards: number;
  allowDeckJokers: boolean;
  staticFirstHandPenalty: number;
}

export function getEffectiveRoundParams(
  round: number,
  bossId: BossModifierId | null,
  activeEffects: AppliedSabotage[],
  extraCardActive = false,
  extraDiscardActive = false,
  extraHandActive = false
): EffectiveRoundParams {
  let target = getRoundTarget(round);
  let handSize = BASE_HAND_SIZE;
  let maxPlays = BASE_PLAYS;
  let maxDiscards = BASE_DISCARDS;
  let allowDeckJokers = true;
  let staticFirstHandPenalty = 0;

  // Apply Boss Modifier
  if (bossId === 'short_hand') handSize -= 1;
  if (bossId === 'tight_discards') maxDiscards -= 1;
  if (bossId === 'high_stakes') target += HIGH_STAKES_TARGET_BONUS;
  if (bossId === 'wild_drought') allowDeckJokers = false;
  if (bossId === 'two_plays') maxPlays = 2;

  // Apply incoming Sabotages
  for (const eff of activeEffects) {
    if (eff.tokenId === 'shrink_hand') handSize -= 1;
    if (eff.tokenId === 'freeze_discard') maxDiscards -= 1;
    if (eff.tokenId === 'tax_target') target += TAX_TARGET_AMOUNT;
    if (eff.tokenId === 'joker_jam') staticFirstHandPenalty += STATIC_FIRST_HAND_PENALTY;
  }

  // Apply player's own activated Bonus Shoppe boosts
  if (extraCardActive) handSize += 1;
  if (extraDiscardActive) maxDiscards += 1;
  if (extraHandActive) maxPlays += 1;

  return {
    target: Math.max(10, target),
    handSize: Math.max(5, handSize),
    maxPlays: Math.max(1, maxPlays),
    maxDiscards: Math.max(0, maxDiscards),
    allowDeckJokers,
    staticFirstHandPenalty,
  };
}

export function createShowdownDeck(
  bankedJoker: JokerCard | null,
  bossId: BossModifierId | null,
  rng: Rng = Math.random
): Card[] {
  const base = createDeck(bankedJoker ? bankedJoker.jokerIndex : null);
  const filtered = bossId === 'wild_drought' ? base.filter((c) => !c.isJoker) : base;
  return shuffleCards(filtered, rng);
}

export interface ShowdownScoreBreakdown {
  basePoints: number;
  finalPoints: number;
  doubled: boolean;
  modifiersApplied: string[];
}

export function scoreShowdownHand(
  evaluated: EvaluatedHand,
  playedCards: Card[],
  doubled: boolean,
  bossId: BossModifierId | null,
  activeEffects: AppliedSabotage[],
  isFirstHandOfRound: boolean
): ShowdownScoreBreakdown {
  let pts = evaluated.points;
  const modifiersApplied: string[] = [];

  if (bossId === 'no_pair_padding' && evaluated.rank === 'pair') {
    pts = 5;
    modifiersApplied.push('Cold Pairs (5 pts)');
  }

  if (bossId === 'hearts_tax') {
    const hasHeart = playedCards.some((c) => !c.isJoker && c.suit === 'hearts');
    if (hasHeart) {
      pts = Math.max(0, pts - 10);
      modifiersApplied.push('Broken Hearts (−10)');
    }
  }

  if (bossId === 'double_step') {
    pts = pts > 0 ? Math.max(5, pts - 5) : 0;
    modifiersApplied.push('House Rake (−5)');
  }

  if (bossId === 'two_plays') {
    pts += 15;
    modifiersApplied.push('Blitz (+15)');
  }

  if (isFirstHandOfRound) {
    const staticCount = activeEffects.filter((e) => e.tokenId === 'joker_jam').length;
    if (staticCount > 0) {
      const drain = staticCount * STATIC_FIRST_HAND_PENALTY;
      pts = Math.max(0, pts - drain);
      modifiersApplied.push(`Static (−${drain})`);
    }
  }

  if (doubled) {
    pts *= 2;
    modifiersApplied.push('Double Score (2×)');
  }

  return {
    basePoints: evaluated.points,
    finalPoints: pts,
    doubled,
    modifiersApplied,
  };
}

export function resolveShowdownPlayerEndOfRound(
  player: ShowdownPlayer,
  round: number,
  bossId: BossModifierId | null
): ShowdownPlayer {
  const params = getEffectiveRoundParams(round, bossId, player.activeEffects);
  const personalTarget = params.target;
  const survived = player.roundScore >= personalTarget;

  if (survived) {
    let excess = Math.max(0, player.roundScore - personalTarget);
    if (bossId === 'high_stakes') {
      excess += HIGH_STAKES_EXCESS_BONUS;
    }
    return {
      ...player,
      roundDone: true,
      excessPoints: excess,
      shieldSavedThisRound: false,
      doubleScoreArmed: false,
      extraCardActive: false,
      extraDiscardActive: false,
      extraHandActive: false,
    };
  }

  // Missed personal target — check Shield!
  if (player.inventory.shield) {
    return {
      ...player,
      roundDone: true,
      excessPoints: 0,
      shieldSavedThisRound: true,
      inventory: { ...player.inventory, shield: false },
      doubleScoreArmed: false,
      extraCardActive: false,
      extraDiscardActive: false,
      extraHandActive: false,
    };
  }

  // Eliminated!
  return {
    ...player,
    status: 'eliminated',
    eliminatedRound: round,
    roundDone: true,
    excessPoints: 0,
    shieldSavedThisRound: false,
    doubleScoreArmed: false,
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
  };
}

export function computeFinalStandings(players: ShowdownPlayer[]): ShowdownPlayer[] {
  return [...players].sort((a, b) => {
    const aAlive = a.status === 'active' ? 1 : 0;
    const bAlive = b.status === 'active' ? 1 : 0;
    if (bAlive !== aAlive) return bAlive - aAlive;

    const aElim = a.eliminatedRound ?? 9999;
    const bElim = b.eliminatedRound ?? 9999;
    if (bElim !== aElim) return bElim - aElim;

    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.bestHandPoints !== a.bestHandPoints) return b.bestHandPoints - a.bestHandPoints;
    return a.seatIndex - b.seatIndex;
  });
}

/**
 * Transitions the room once every active (or just-eliminated-this-round) player has finished PLAYING.
 */
export function resolveAfterPlayingPhase(
  room: ShowdownRoom,
  players: ShowdownPlayer[]
): { room: ShowdownRoom; players: ShowdownPlayer[]; nextPhase: ShowdownPhase } {
  const survivors = players.filter((p) => p.status === 'active');
  const reachedMaxRounds =
    typeof room.settings.maxRounds === 'number' &&
    room.settings.maxRounds > 0 &&
    room.round >= room.settings.maxRounds;

  if (survivors.length <= 1 || reachedMaxRounds) {
    const standings = computeFinalStandings(players);
    return {
      nextPhase: 'GAME_OVER',
      room: {
        ...room,
        phase: 'GAME_OVER',
        winnerPlayerId: standings[0]?.id ?? null,
        updatedAt: new Date().toISOString(),
      },
      players,
    };
  }

  const draftOrder = computeDescendingDraftOrder(players);
  const resetShopPlayers = players.map((p) => ({
    ...p,
    sabotageTargetedCountThisShop: 0,
    sabotageTargetedByName: null,
    sabotagePickedThisShop: false,
    shopReady: p.status !== 'active',
  }));

  return {
    nextPhase: 'SHOP',
    room: {
      ...room,
      phase: 'SHOP',
      shopDraftOrder: draftOrder,
      shopDraftIndex: 0,
      shopDraftComplete: draftOrder.length === 0,
      updatedAt: new Date().toISOString(),
    },
    players: resetShopPlayers,
  };
}

/**
 * Advances from SHOP into either BOSS_SELECT (Rounds 3, 6, 9...) or PLAYING.
 */
export function advanceFromShopPhase(
  room: ShowdownRoom,
  players: ShowdownPlayer[],
  rng: Rng = Math.random
): { room: ShowdownRoom; players: ShowdownPlayer[]; nextPhase: ShowdownPhase } {
  const nextRound = room.round + 1;
  const baseTarget = getRoundTarget(nextRound);
  const bossRound = isBossRound(nextRound);

  // Move pending sabotages into activeEffects for the upcoming round & reset round counters
  const preparedPlayers = players.map((p) => {
    if (p.status !== 'active') return p;
    return {
      ...p,
      roundScore: 0,
      excessPoints: 0,
      playedHandsThisRound: [],
      lastPlayedHand: null,
      activeEffects: p.pendingSabotages,
      pendingSabotages: [],
      sabotageTargetedCountThisShop: 0,
      sabotageTargetedByName: null,
      sabotagePickedThisShop: false,
      shopReady: false,
      roundDone: false,
      shieldSavedThisRound: false,
      extraCardActive: false,
      extraDiscardActive: false,
      extraHandActive: false,
      doubleScoreArmed: false,
    };
  });

  if (bossRound) {
    const selector = pickBossSelector(preparedPlayers);
    const options = pickBossOptions(rng);
    return {
      nextPhase: 'BOSS_SELECT',
      room: {
        ...room,
        phase: 'BOSS_SELECT',
        round: nextRound,
        roundTarget: baseTarget,
        activeBossId: null,
        bossOptions: options,
        bossSelectorPlayerId: selector?.id ?? null,
        shopDraftOrder: [],
        shopDraftIndex: 0,
        shopDraftComplete: false,
        updatedAt: new Date().toISOString(),
      },
      players: preparedPlayers,
    };
  }

  // Normal round: deal fresh parameters straight into PLAYING
  const playingPlayers = preparedPlayers.map((p) => {
    if (p.status !== 'active') return p;
    const params = getEffectiveRoundParams(nextRound, null, p.activeEffects);
    return {
      ...p,
      playsLeft: params.maxPlays,
      discardsLeft: params.maxDiscards,
    };
  });

  return {
    nextPhase: 'PLAYING',
    room: {
      ...room,
      phase: 'PLAYING',
      round: nextRound,
      roundTarget: baseTarget,
      activeBossId: null,
      bossOptions: [],
      bossSelectorPlayerId: null,
      shopDraftOrder: [],
      shopDraftIndex: 0,
      shopDraftComplete: false,
      updatedAt: new Date().toISOString(),
    },
    players: playingPlayers,
  };
}

export function getBossName(bossId: BossModifierId | null): string {
  if (!bossId) return 'Standard Round';
  return BOSS_MODIFIER_MAP[bossId]?.name ?? bossId;
}

export function shouldStartInBossSelect(startingRound: number): boolean {
  return isBossRound(startingRound);
}

export function allActivePlayersDone(players: ShowdownPlayer[]): boolean {
  const active = players.filter((p) => p.status === 'active');
  return active.length > 0 && active.every((p) => p.roundDone);
}

export function allActivePlayersShopReady(room: ShowdownRoom, players: ShowdownPlayer[]): boolean {
  if (!room.shopDraftComplete) return false;
  const active = players.filter((p) => p.status === 'active');
  return active.length > 0 && active.every((p) => p.shopReady);
}
