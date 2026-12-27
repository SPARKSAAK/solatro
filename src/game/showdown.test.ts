import test from 'node:test';
import assert from 'node:assert/strict';
import { createEmptyInventory } from './engine';
import { evaluatePokerHand } from './poker';
import { formatShowdownSummaryText } from './shareCard';
import {
  chooseBotAction,
  chooseBotBossOption,
  chooseBotSabotagePick,
  chooseBotShopPurchases,
} from './showdownBot';
import {
  applyShowdownPlayHand,
  dealFreshShowdownHand,
  drawShowdownCards,
} from './showdownHandOps';
import {
  advanceFromShopPhase,
  applySabotagePickState,
  computeDescendingDraftOrder,
  computeFinalStandings,
  getEffectiveRoundParams,
  getEligibleSabotageTargets,
  isBossRound,
  pickBossSelector,
  resolveAfterPlayingPhase,
  resolveShowdownPlayerEndOfRound,
  scoreShowdownHand,
  validateSabotagePick,
} from './showdownRules';
import {
  generateRoomCode,
  isValidRoomCode,
  normalizeRoomCode,
  ShowdownPlayer,
  ShowdownRoom,
} from './showdownTypes';
import { Card } from './types';

function makePlayer(overrides: Partial<ShowdownPlayer> & { id: string; displayName: string; seatIndex: number }): ShowdownPlayer {
  return {
    roomId: 'room-1',
    userId: overrides.isBot ? null : `user-${overrides.id}`,
    isBot: false,
    botDifficulty: 'balanced',
    isHost: overrides.seatIndex === 0,
    status: 'active',
    roundScore: 0,
    totalScore: 0,
    excessPoints: 0,
    playsLeft: 3,
    discardsLeft: 3,
    handCount: 0,
    bankedJoker: null,
    lastPlayedHand: null,
    playedHandsThisRound: [],
    inventory: createEmptyInventory(),
    activeEffects: [],
    pendingSabotages: [],
    sabotageTargetedCountThisShop: 0,
    sabotageTargetedByName: null,
    sabotagePickedThisShop: false,
    sabotagesSentTotal: 0,
    sabotagesReceivedTotal: 0,
    shopReady: false,
    roundDone: false,
    shieldSavedThisRound: false,
    extraCardActive: false,
    extraDiscardActive: false,
    extraHandActive: false,
    doubleScoreArmed: false,
    eliminatedRound: null,
    bestHandLabel: null,
    bestHandPoints: 0,
    ...overrides,
  };
}

function makeRoom(overrides: Partial<ShowdownRoom> = {}): ShowdownRoom {
  return {
    id: 'room-1',
    code: 'TEST',
    hostUserId: 'user-p1',
    phase: 'LOBBY',
    round: 1,
    roundTarget: 25,
    activeBossId: null,
    bossOptions: [],
    bossSelectorPlayerId: null,
    shopDraftOrder: [],
    shopDraftIndex: 0,
    shopDraftComplete: false,
    winnerPlayerId: null,
    settings: { maxPlayers: 4, startingRound: 1, botSpeedMs: 850 },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function std(rank: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14, suit: 'spades' | 'hearts' | 'diamonds' | 'clubs'): Card {
  return { id: `${suit}-${rank}`, isJoker: false, rank, suit };
}

test('Room codes are 4 uppercase letters and normalize cleanly', () => {
  for (let i = 0; i < 20; i += 1) {
    const code = generateRoomCode();
    assert.equal(isValidRoomCode(code), true, `Expected valid 4-letter code, got ${code}`);
  }
  assert.equal(normalizeRoomCode('ab12cd'), 'ABCD');
  assert.equal(normalizeRoomCode(' qz!p '), 'QZP');
  assert.equal(isValidRoomCode('ABC'), false);
  assert.equal(isValidRoomCode('abcd'), false);
  assert.equal(isValidRoomCode('AB1D'), false);
  assert.equal(isValidRoomCode('KQRT'), true);
});

test('Boss rounds trigger strictly on Rounds 3, 6, 9...', () => {
  assert.equal(isBossRound(1), false);
  assert.equal(isBossRound(2), false);
  assert.equal(isBossRound(3), true);
  assert.equal(isBossRound(4), false);
  assert.equal(isBossRound(5), false);
  assert.equal(isBossRound(6), true);
  assert.equal(isBossRound(9), true);
  assert.equal(isBossRound(12), true);
});

test('Boss selector picks the lowest total-score survivor (catch-up agency)', () => {
  const players = [
    makePlayer({ id: 'p1', displayName: 'Leader', seatIndex: 0, totalScore: 150 }),
    makePlayer({ id: 'p2', displayName: 'Mid', seatIndex: 1, totalScore: 90 }),
    makePlayer({ id: 'p3', displayName: 'Trailing', seatIndex: 2, totalScore: 45 }),
    makePlayer({ id: 'p4', displayName: 'Out', seatIndex: 3, totalScore: 10, status: 'eliminated' }),
  ];
  assert.equal(pickBossSelector(players)?.id, 'p3');
});

test('SHOP sabotage draft order is descending total score (leader picks 1st)', () => {
  const players = [
    makePlayer({ id: 'p1', displayName: 'Low', seatIndex: 0, totalScore: 40 }),
    makePlayer({ id: 'p2', displayName: 'High', seatIndex: 1, totalScore: 200 }),
    makePlayer({ id: 'p3', displayName: 'Mid', seatIndex: 2, totalScore: 110 }),
    makePlayer({ id: 'p4', displayName: 'Elim', seatIndex: 3, totalScore: 999, status: 'eliminated' }),
  ];
  assert.deepEqual(computeDescendingDraftOrder(players), ['p2', 'p3', 'p1']);
});

test('Anti-dogpile lock enforces max 1 sabotage target per player per shop', () => {
  let players = [
    makePlayer({ id: 'p1', displayName: 'Alice', seatIndex: 0, totalScore: 150 }),
    makePlayer({ id: 'p2', displayName: 'Bob', seatIndex: 1, totalScore: 100 }),
    makePlayer({ id: 'p3', displayName: 'Cara', seatIndex: 2, totalScore: 60 }),
    makePlayer({ id: 'p4', displayName: 'Dan', seatIndex: 3, totalScore: 30 }),
  ];
  let room = makeRoom({
    phase: 'SHOP',
    round: 1,
    shopDraftOrder: computeDescendingDraftOrder(players),
    shopDraftIndex: 0,
  });

  // Out-of-turn blocked
  assert.equal(validateSabotagePick(room, players, 'p2', 'shrink_hand', 'p1').valid, false);
  // Self-sabotage blocked
  assert.equal(validateSabotagePick(room, players, 'p1', 'shrink_hand', 'p1').valid, false);

  // Alice hits Bob -> valid
  let step = applySabotagePickState(room, players, 'p1', 'shrink_hand', 'p2');
  assert.equal(step.error, null);
  room = step.room;
  players = step.players;

  // Bob attempts to hit Alice (valid), wait: test Bob trying to hit Bob (invalid) or Cara trying to hit Bob!
  step = applySabotagePickState(room, players, 'p2', 'tax_target', 'p3');
  assert.equal(step.error, null);
  room = step.room;
  players = step.players;

  // Cara tries to DOGPILE Bob (already hit by Alice!) -> BLOCKED!
  const dogpile = applySabotagePickState(room, players, 'p3', 'freeze_discard', 'p2');
  assert.ok(dogpile.error?.toLowerCase().includes('anti-dogpile'));

  // Cara hits Dan -> valid
  step = applySabotagePickState(room, players, 'p3', 'freeze_discard', 'p4');
  assert.equal(step.error, null);
  room = step.room;
  players = step.players;

  // Dan hits Alice -> valid & completes draft!
  step = applySabotagePickState(room, players, 'p4', 'joker_jam', 'p1');
  assert.equal(step.error, null);
  assert.equal(step.room.shopDraftComplete, true);
  assert.ok(step.players.every((p) => p.sabotageTargetedCountThisShop === 1));
});

test('3-player mutual swap leaves last player with no valid target and bot skips cleanly', () => {
  let players = [
    makePlayer({ id: 'a', displayName: 'A', seatIndex: 0, totalScore: 100 }),
    makePlayer({ id: 'b', displayName: 'B', seatIndex: 1, totalScore: 80 }),
    makePlayer({ id: 'c', displayName: 'C', seatIndex: 2, totalScore: 60, isBot: true }),
  ];
  let room = makeRoom({
    phase: 'SHOP',
    round: 1,
    shopDraftOrder: ['a', 'b', 'c'],
  });

  ({ room, players } = applySabotagePickState(room, players, 'a', 'shrink_hand', 'b'));
  ({ room, players } = applySabotagePickState(room, players, 'b', 'tax_target', 'a'));

  // Both A and B are locked, so C has 0 eligible targets
  assert.equal(getEligibleSabotageTargets(players, 'c').length, 0);
  const botPick = chooseBotSabotagePick(players, 'c', 'sharp');
  assert.equal(botPick.tokenId, 'skip');
  assert.equal(botPick.targetPlayerId, null);

  const final = applySabotagePickState(room, players, 'c', botPick.tokenId, botPick.targetPlayerId);
  assert.equal(final.error, null);
  assert.equal(final.room.shopDraftComplete, true);
});

test('Boss modifiers and Sabotage tokens accurately modify scoring and round params', () => {
  // Hearts tax (-10)
  const pairHearts = [std(10, 'hearts'), std(10, 'spades')];
  const evalPair = evaluatePokerHand(pairHearts)!;
  const broken = scoreShowdownHand(evalPair, pairHearts, false, 'hearts_tax', [], true);
  assert.equal(broken.finalPoints, 0);

  // Cold Pairs (pair = 5)
  const cold = scoreShowdownHand(evalPair, pairHearts, false, 'no_pair_padding', [], true);
  assert.equal(cold.finalPoints, 5);

  // Blitz Round (+15, 2 plays)
  const blitz = scoreShowdownHand(evalPair, pairHearts, false, 'two_plays', [], true);
  assert.equal(blitz.finalPoints, 25);
  assert.equal(getEffectiveRoundParams(3, 'two_plays', []).maxPlays, 2);

  // Static sabotage applies ONLY on first hand of round
  const staticEffects = [{ tokenId: 'joker_jam' as const, fromPlayerId: 'x', fromName: 'Rival' }];
  assert.equal(scoreShowdownHand(evalPair, pairHearts, false, null, staticEffects, true).finalPoints, 0);
  assert.equal(scoreShowdownHand(evalPair, pairHearts, false, null, staticEffects, false).finalPoints, 10);

  // Combined Boss + Sabotage params
  const params = getEffectiveRoundParams(3, 'short_hand', [
    { tokenId: 'shrink_hand', fromPlayerId: 'x', fromName: 'Rival' },
    { tokenId: 'freeze_discard', fromPlayerId: 'x', fromName: 'Rival' },
    { tokenId: 'tax_target', fromPlayerId: 'x', fromName: 'Rival' },
  ]);
  assert.equal(params.handSize, 6);
  assert.equal(params.maxDiscards, 2);
  assert.equal(params.target, 90);
});

test('High Stakes bonus excess and Shield save work accurately', () => {
  const highStakesWin = makePlayer({ id: 'p1', displayName: 'A', seatIndex: 0, roundScore: 110 });
  const res1 = resolveShowdownPlayerEndOfRound(highStakesWin, 3, 'high_stakes');
  // Base target R3 = 75 + 25 = 100 -> excess = 10 + 15 = 25
  assert.equal(res1.status, 'active');
  assert.equal(res1.excessPoints, 25);

  const shieldUser = makePlayer({
    id: 'p2',
    displayName: 'B',
    seatIndex: 1,
    roundScore: 10,
    inventory: { ...createEmptyInventory(), shield: true },
  });
  const res2 = resolveShowdownPlayerEndOfRound(shieldUser, 1, null);
  assert.equal(res2.status, 'active');
  assert.equal(res2.shieldSavedThisRound, true);
  assert.equal(res2.inventory.shield, false);

  const elimUser = makePlayer({ id: 'p3', displayName: 'C', seatIndex: 2, roundScore: 10 });
  const res3 = resolveShowdownPlayerEndOfRound(elimUser, 1, null);
  assert.equal(res3.status, 'eliminated');
  assert.equal(res3.eliminatedRound, 1);
});

test('Round state machine advances R1 -> SHOP -> R2 -> SHOP -> R3 BOSS_SELECT -> GAME_OVER', () => {
  let players = [
    makePlayer({ id: 'p1', displayName: 'A', seatIndex: 0, roundScore: 50, totalScore: 50, roundDone: true }),
    makePlayer({ id: 'p2', displayName: 'B', seatIndex: 1, roundScore: 40, totalScore: 40, roundDone: true }),
  ];
  let room = makeRoom({ phase: 'PLAYING', round: 1, roundTarget: 25 });

  // R1 -> SHOP
  let trans = resolveAfterPlayingPhase(room, players);
  assert.equal(trans.nextPhase, 'SHOP');
  assert.deepEqual(trans.room.shopDraftOrder, ['p1', 'p2']);

  // Advance to R2 -> PLAYING
  trans = advanceFromShopPhase({ ...trans.room, shopDraftComplete: true }, trans.players);
  assert.equal(trans.nextPhase, 'PLAYING');
  assert.equal(trans.room.round, 2);

  // R2 -> SHOP -> R3 BOSS_SELECT
  trans = resolveAfterPlayingPhase(trans.room, trans.players.map((p) => ({ ...p, roundDone: true })));
  assert.equal(trans.nextPhase, 'SHOP');
  trans = advanceFromShopPhase({ ...trans.room, shopDraftComplete: true }, trans.players);
  assert.equal(trans.nextPhase, 'BOSS_SELECT');
  assert.equal(trans.room.round, 3);
  assert.equal(trans.room.bossOptions.length, 3);
  assert.equal(trans.room.bossSelectorPlayerId, 'p2'); // lowest total score

  // 1 survivor -> GAME_OVER
  const finalPlayers = [
    { ...players[0], status: 'active' as const, totalScore: 220 },
    { ...players[1], status: 'eliminated' as const, eliminatedRound: 3, totalScore: 110 },
  ];
  trans = resolveAfterPlayingPhase(trans.room, finalPlayers);
  assert.equal(trans.nextPhase, 'GAME_OVER');
  assert.equal(trans.room.winnerPlayerId, 'p1');
  assert.equal(computeFinalStandings(finalPlayers)[0].id, 'p1');
});

test('Joker banking and 2nd-Joker destruction work in Showdown hand ops', () => {
  const player = makePlayer({ id: 'p1', displayName: 'A', seatIndex: 0 });
  const priv = {
    playerId: 'p1',
    roomId: 'room-1',
    userId: 'user-p1',
    round: 1,
    deck: [
      std(2, 'clubs'),
      { id: 'joker-1', isJoker: true as const, jokerIndex: 1 as const },
      std(14, 'spades'),
    ],
    hand: [],
    discardPile: [],
  };

  const first = drawShowdownCards(player, priv, 2);
  assert.equal(first.player.bankedJoker?.id, 'joker-1');
  assert.deepEqual(first.jokerEvents, ['joker_banked']);
  assert.equal(first.privateHand.hand.length, 2);

  // Draw 2nd joker -> destroys both!
  const second = drawShowdownCards(
    first.player,
    {
      ...first.privateHand,
      deck: [std(9, 'hearts'), { id: 'joker-2', isJoker: true, jokerIndex: 2 }],
    },
    3
  );
  assert.equal(second.player.bankedJoker, null);
  assert.deepEqual(second.jokerEvents, ['joker_destroyed']);
  assert.equal(second.privateHand.hand.length, 3);
});

test('CPU bot can play a full round, pick boss, shop, and draft sabotage legally', () => {
  const bot = makePlayer({ id: 'bot1', displayName: 'Vega CPU', seatIndex: 1, isBot: true, botDifficulty: 'sharp' });
  const dealt = dealFreshShowdownHand(bot, 1, null);
  let curP = dealt.player;
  let curH = dealt.privateHand;

  let safety = 0;
  while (!curP.roundDone && safety < 20) {
    safety += 1;
    const dec = chooseBotAction(curP, curH, 1, null, 'sharp');
    if (dec.type === 'play') {
      const res = applyShowdownPlayHand(curP, curH, dec.cardIds, dec.includeJoker, 1, null);
      assert.ok(res);
      curP = res.player;
      curH = res.privateHand;
    } else if (dec.type === 'discard') {
      curP = { ...curP, discardsLeft: curP.discardsLeft - 1 };
    } else {
      curP = resolveShowdownPlayerEndOfRound(curP, 1, null);
    }
  }
  assert.equal(curP.roundDone, true);
  assert.ok(curP.totalScore > 0);
  assert.ok(chooseBotBossOption(['short_hand', 'two_plays', 'wild_drought'], 'sharp') === 'two_plays');
  assert.deepEqual(chooseBotShopPurchases(160, createEmptyInventory(), 'sharp'), ['shield', 'extra_card']);
});

test('House Rake (double_step) does not raise a 0-point hand up to 5 points', () => {
  const pair = [std(9, 'spades'), std(9, 'clubs')];
  const evalPair = evaluatePokerHand(pair)!;
  // Pair = 10 -> House Rake (-5) = 5
  assert.equal(scoreShowdownHand(evalPair, pair, false, 'double_step', [], true).finalPoints, 5);
  // Pair = 10 -> Static (-10) = 0 (first hand), so House Rake should NOT bump it back up to 5!
  const staticEffects = [{ tokenId: 'joker_jam' as const, fromPlayerId: 'x', fromName: 'Rival' }];
  const withStatic = scoreShowdownHand(evalPair, pair, false, 'double_step', staticEffects, true);
  assert.equal(withStatic.finalPoints, 0);
});

test('7-Round Showdown format ends after Round 7 even with multiple survivors', () => {
  const players = [
    makePlayer({ id: 'p1', displayName: 'Maya', seatIndex: 0, totalScore: 540, roundDone: true, bestHandLabel: 'Full House', bestHandPoints: 60 }),
    makePlayer({ id: 'p2', displayName: 'Ace', seatIndex: 1, totalScore: 610, roundDone: true, bestHandLabel: 'Four of a Kind', bestHandPoints: 100 }),
    makePlayer({ id: 'p3', displayName: 'Vega CPU', seatIndex: 2, totalScore: 220, status: 'eliminated', eliminatedRound: 4 }),
  ];

  const r6Room = makeRoom({
    phase: 'PLAYING',
    round: 6,
    settings: { maxPlayers: 4, startingRound: 1, botSpeedMs: 850, maxRounds: 7 },
  });
  assert.equal(resolveAfterPlayingPhase(r6Room, players).nextPhase, 'SHOP');

  const r7Room = makeRoom({
    phase: 'PLAYING',
    round: 7,
    settings: { maxPlayers: 4, startingRound: 1, botSpeedMs: 850, maxRounds: 7 },
  });
  const end = resolveAfterPlayingPhase(r7Room, players);
  assert.equal(end.nextPhase, 'GAME_OVER');
  assert.equal(end.room.winnerPlayerId, 'p2');

  const summary = formatShowdownSummaryText(end.room, players);
  assert.ok(summary.includes('Ace Wins!'));
  assert.ok(summary.includes('7-Round Match'));
  assert.ok(summary.includes('1. Ace — 610 pts'));
});

test('dealFreshShowdownHand tags privateHand with exact round number', () => {
  const p = makePlayer({ id: 'p1', displayName: 'A', seatIndex: 0 });
  const r1 = dealFreshShowdownHand(p, 1, null);
  const r3 = dealFreshShowdownHand(p, 3, 'wild_drought');
  assert.equal(r1.privateHand.round, 1);
  assert.equal(r3.privateHand.round, 3);
  // Wild Drought removes all unbanked Jokers from deck and hand
  assert.equal(r3.privateHand.deck.some((c) => c.isJoker), false);
  assert.equal(r3.privateHand.hand.some((c) => c.isJoker), false);
  assert.equal(r3.player.bankedJoker, null);
});
