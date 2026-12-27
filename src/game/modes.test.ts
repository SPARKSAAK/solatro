import test from 'node:test';
import assert from 'node:assert/strict';
import { sound } from './audio';
import {
  applySabotage,
  determineDuelOutcome,
  generateRoomCode,
  resolveEndOfRound,
  runBotDuelRound,
  startNewRun,
  startNextRound,
  startPlayer2Turn,
} from './engine';
import { formatMatchSummaryText } from './shareCard';
import {
  BASE_DISCARDS,
  SABOTAGE_DISCARD_PENALTY,
  SABOTAGE_TARGET_PENALTY,
  SEVEN_ROUND_LIMIT,
} from './types';

test('generateRoomCode returns SLT-XXXX format', () => {
  const code = generateRoomCode(() => 0.1);
  assert.match(code, /^SLT-[A-Z0-9]{4}$/);
});

test('7-Round Match ends with victory when clearing Round 7', () => {
  const { state } = startNewRun(Math.random, {
    sevenRoundMatch: true,
    singleDeckDuel: false,
    roomName: 'Sprint Table',
    roomCode: 'SLT-7777',
  });
  assert.equal(state.maxRounds, SEVEN_ROUND_LIMIT);
  assert.equal(state.players, null);

  state.round = SEVEN_ROUND_LIMIT;
  state.roundTarget = 175;
  state.roundScore = 190;
  state.totalScore = 820;

  const end = resolveEndOfRound(state);
  assert.equal(end.phase, 'gameover');
  assert.equal(end.outcome, 'victory');
  assert.equal(end.roundHistory.length, 1);
  assert.equal(end.roundHistory[0].cleared, true);
});

test('7-Round Match busts if Round target is missed without Shield', () => {
  const { state } = startNewRun(Math.random, {
    sevenRoundMatch: true,
    singleDeckDuel: false,
  });
  state.round = 3;
  state.roundTarget = 75;
  state.roundScore = 40;

  const end = resolveEndOfRound(state);
  assert.equal(end.phase, 'gameover');
  assert.equal(end.outcome, 'bust');
  assert.equal(end.roundHistory[0].cleared, false);
});

test('Single-Deck 2-Player Duel shares one 54-card deck and uses Sabotage', () => {
  const { state } = startNewRun(() => 0.2, {
    singleDeckDuel: true,
    sevenRoundMatch: true,
    opponentType: 'local',
    roomCode: 'SLT-DUEL',
  });

  assert.ok(state.players);
  assert.equal(state.sabotageCharges, 1);
  // 54 cards total minus 8 dealt to P1 (plus possibly banked joker(s))
  const initialRemaining = state.deck.length;
  assert.ok(initialRemaining <= 46);

  // Player 1 applies target_tax sabotage
  const sab = applySabotage(state, 'target_tax');
  assert.ok(sab);
  assert.equal(sab.state.sabotageCharges, 0);
  assert.equal(sab.state.lastEvent?.title, 'Sabotage Applied');
  assert.equal(sab.state.players?.[1].pendingTargetPenalty, SABOTAGE_TARGET_PENALTY);

  // Player 1 clears round 1 -> handoff
  const p1Finished = resolveEndOfRound({ ...sab.state, roundScore: 35, totalScore: 35 });
  assert.equal(p1Finished.phase, 'handoff');
  assert.equal(p1Finished.deck.length, initialRemaining);

  // Player 2 draws from the SAME remaining deck and gets the +15 target penalty
  const p2Turn = startPlayer2Turn(p1Finished, () => 0.3);
  assert.equal(p2Turn.state.phase, 'playing');
  assert.equal(p2Turn.state.activePlayerIndex, 1);
  assert.equal(p2Turn.state.roundTarget, 25 + SABOTAGE_TARGET_PENALTY);
  assert.ok(p2Turn.state.deck.length < initialRemaining);
});

test('Sabotage discard_snatch strips 1 discard from opponent turn', () => {
  const { state } = startNewRun(() => 0.4, {
    singleDeckDuel: true,
    opponentType: 'local',
  });
  const sab = applySabotage(state, 'discard_snatch');
  assert.ok(sab);
  assert.equal(sab.state.players?.[1].pendingDiscardPenalty, SABOTAGE_DISCARD_PENALTY);

  const handoff = resolveEndOfRound({ ...sab.state, roundScore: 30, totalScore: 30 });
  const p2 = startPlayer2Turn(handoff, () => 0.4).state;
  assert.equal(p2.discardsLeft, BASE_DISCARDS - SABOTAGE_DISCARD_PENALTY);
});

test('Rival Bot plays its turn on the shared deck and advances to shop', () => {
  const { state } = startNewRun(() => 0.25, {
    singleDeckDuel: true,
    sevenRoundMatch: true,
    opponentType: 'bot',
  });
  const handoff = resolveEndOfRound({ ...state, roundScore: 40, totalScore: 40 });
  assert.equal(handoff.phase, 'handoff');

  const botRes = runBotDuelRound(handoff, () => 0.1);
  assert.ok(botRes.state.players);
  assert.ok(botRes.state.players[1].handsPlayedTotal >= 1);
  assert.ok(botRes.state.roundHistory[0].player2Score !== undefined);
  assert.ok(botRes.state.phase === 'shop' || botRes.state.phase === 'gameover');

  // If bot fired a sabotage during round 1, P1 receives the penalty at start of round 2
  if (botRes.state.phase === 'shop' && botRes.sabotageNotice) {
    assert.equal(botRes.sabotageNotice.incoming, true);
    const next = startNextRound(botRes.state, () => 0.5).state;
    const hitTarget = next.roundTarget > 50;
    const hitDiscard = next.discardsLeft < BASE_DISCARDS;
    assert.equal(hitTarget || hitDiscard, true);
  }
});

test('determineDuelOutcome compares bust status then totalScore', () => {
  const { state } = startNewRun(() => 0.5, { singleDeckDuel: true });
  assert.ok(state.players);
  const [p1, p2] = state.players;
  assert.equal(determineDuelOutcome({ ...p1, totalScore: 100 }, { ...p2, totalScore: 60 }), 'duel_win');
  assert.equal(determineDuelOutcome({ ...p1, totalScore: 50 }, { ...p2, totalScore: 80 }), 'duel_loss');
  assert.equal(determineDuelOutcome({ ...p1, totalScore: 70 }, { ...p2, totalScore: 70 }), 'duel_draw');
  assert.equal(
    determineDuelOutcome({ ...p1, busted: true, totalScore: 200 }, { ...p2, busted: false, totalScore: 100 }),
    'duel_loss'
  );
});

test('formatMatchSummaryText formats duel & solo summary cleanly', () => {
  const { state } = startNewRun(() => 0.2, {
    sevenRoundMatch: true,
    singleDeckDuel: true,
    roomCode: 'SLT-99AA',
  });
  state.outcome = 'duel_win';
  state.bestHandPlayed = { label: 'Flush', points: 50, strength: 6 };
  state.roundHistory = [{ round: 1, player1Score: 50, player2Score: 30, target: 25, cleared: true }];
  if (state.players) {
    state.players[0].totalScore = 50;
    state.players[1].totalScore = 30;
  }

  const text = formatMatchSummaryText(state);
  assert.match(text, /SOLATRO/);
  assert.match(text, /SLT-99AA/);
  assert.match(text, /7-Round Match/);
  assert.match(text, /2P Single-Deck Duel/);
  assert.match(text, /Flush \(\+50\)/);
  assert.match(text, /50 vs Rival Bot 30/);
});

test('SoundEngine mute toggle and all foley methods safely no-op in Node', () => {
  const initial = sound.isMuted();
  const toggled = sound.toggleMute();
  assert.equal(toggled, !initial);
  sound.setMuted(false);
  sound.cardFlip();
  sound.chipClink();
  sound.jokerChime();
  sound.bustThud();
  sound.sabotageSnap();
  sound.setMuted(initial);
  assert.equal(sound.isMuted(), initial);
});
