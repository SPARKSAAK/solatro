import test from 'node:test';
import assert from 'node:assert/strict';
import {
  activateBonusItem,
  applyDiscard,
  applyPlayHand,
  canPurchaseShopItem,
  createDeck,
  createInitialTitleState,
  drawToHandSize,
  getEffectiveHandSize,
  getEffectiveMaxDiscards,
  getEffectiveMaxPlays,
  getLiveHandPreview,
  getRoundTarget,
  purchaseShopItem,
  resolveEndOfRound,
  startNextRound,
  toggleBankedJokerSelection,
  toggleCardSelection,
  toggleDoubleScore,
} from './engine';
import { Card } from './types';

function std(
  rank: 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14,
  suit: 'spades' | 'hearts' | 'diamonds' | 'clubs'
): Card {
  return { id: `${suit}-${rank}`, isJoker: false, rank, suit };
}

test('Deck has 54 cards: 52 standard + 2 Jokers', () => {
  const deck = createDeck();
  assert.equal(deck.length, 54);
  const jokers = deck.filter((c) => c.isJoker);
  assert.equal(jokers.length, 2);
});

test('Targets start at 25 and increase by +25 each round', () => {
  assert.equal(getRoundTarget(1), 25);
  assert.equal(getRoundTarget(2), 50);
  assert.equal(getRoundTarget(3), 75);
  assert.equal(getRoundTarget(5), 125);
});

test('Drawing 1st Joker banks it and replaces in hand', () => {
  const state = createInitialTitleState();
  state.phase = 'playing';
  state.deck = [
    std(2, 'clubs'),
    std(5, 'diamonds'),
    { id: 'joker-1', isJoker: true, jokerIndex: 1 },
    std(14, 'spades'),
  ];
  state.hand = [];

  const result = drawToHandSize(state, Math.random, 3);
  assert.equal(result.state.hand.length, 3);
  assert.ok(result.state.bankedJoker);
  assert.equal(result.state.bankedJoker.id, 'joker-1');
  assert.equal(result.jokerEvents.includes('joker_banked'), true);
  assert.equal(result.state.hand.some((c) => c.isJoker), false);
});

test('Drawing 2nd Joker while holding one destroys both and replaces in hand', () => {
  const state = createInitialTitleState();
  state.phase = 'playing';
  state.bankedJoker = { id: 'joker-1', isJoker: true, jokerIndex: 1 };
  state.includeBankedJoker = true;
  state.deck = [
    std(9, 'hearts'),
    { id: 'joker-2', isJoker: true, jokerIndex: 2 },
    std(13, 'spades'),
  ];
  state.hand = [];

  const result = drawToHandSize(state, Math.random, 2);
  assert.equal(result.state.hand.length, 2);
  assert.equal(result.state.bankedJoker, null);
  assert.equal(result.state.includeBankedJoker, false);
  assert.equal(result.jokerEvents.includes('joker_destroyed'), true);
  assert.equal(result.state.jokersDestroyedTotal, 1);
});

test('Only one instance of each Bonus Shoppe item can be owned at a time', () => {
  const base = createInitialTitleState();
  base.phase = 'shop';
  base.excessPoints = 500;

  let s = purchaseShopItem(base, 'extra_card');
  assert.equal(s.inventory.extra_card, true);
  assert.equal(s.excessPoints, 490);
  assert.equal(canPurchaseShopItem(s, 'extra_card'), false);

  // Attempting to buy a second copy is blocked
  const duplicate = purchaseShopItem(s, 'extra_card');
  assert.equal(duplicate.excessPoints, 490);

  // Same for Shield
  s = purchaseShopItem(s, 'shield');
  assert.equal(s.inventory.shield, true);
  assert.equal(canPurchaseShopItem(s, 'shield'), false);
  assert.equal(purchaseShopItem(s, 'shield').excessPoints, 340);

  // Unspent points expire when next round starts, while inventory stays held
  const next = startNextRound(s).state;
  assert.equal(next.excessPoints, 0);
  assert.equal(next.inventory.extra_card, true);
  assert.equal(next.inventory.shield, true);
  assert.equal(next.extraCardActive, false);
  assert.equal(next.hand.length, 8);
});

test('Extra Card, Extra Discard, and Extra Hand activate for one round only', () => {
  const base = createInitialTitleState();
  base.phase = 'playing';
  base.inventory.extra_card = true;
  base.inventory.extra_discard = true;
  base.inventory.extra_hand = true;
  base.hand = [
    std(14, 'spades'),
    std(13, 'spades'),
    std(12, 'spades'),
    std(11, 'spades'),
    std(9, 'hearts'),
    std(8, 'hearts'),
    std(7, 'clubs'),
    std(6, 'diamonds'),
  ];
  base.deck = [std(5, 'spades'), std(4, 'hearts')];

  // Activate Extra Card -> draws 9th card for this round only
  const cardRes = activateBonusItem(base, 'extra_card');
  assert.ok(cardRes);
  let s = cardRes.state;
  assert.equal(s.inventory.extra_card, false);
  assert.equal(s.extraCardActive, true);
  assert.equal(getEffectiveHandSize(s), 9);
  assert.equal(s.hand.length, 9);

  // Activate Extra Discard -> +1 discard for this round
  const discardRes = activateBonusItem(s, 'extra_discard');
  assert.ok(discardRes);
  s = discardRes.state;
  assert.equal(s.inventory.extra_discard, false);
  assert.equal(s.extraDiscardActive, true);
  assert.equal(getEffectiveMaxDiscards(s), 4);
  assert.equal(s.discardsLeft, 4);

  // Activate Extra Hand -> +1 play for this round
  const handRes = activateBonusItem(s, 'extra_hand');
  assert.ok(handRes);
  s = handRes.state;
  assert.equal(s.inventory.extra_hand, false);
  assert.equal(s.extraHandActive, true);
  assert.equal(getEffectiveMaxPlays(s), 4);
  assert.equal(s.playsLeft, 4);

  // Ending the round resets all one-round boosts cleanly back to base limits
  s.roundScore = s.roundTarget;
  const shop = resolveEndOfRound(s);
  assert.equal(shop.phase, 'shop');
  assert.equal(shop.extraCardActive, false);
  assert.equal(shop.extraDiscardActive, false);
  assert.equal(shop.extraHandActive, false);

  const next = startNextRound(shop).state;
  assert.equal(getEffectiveHandSize(next), 8);
  assert.equal(getEffectiveMaxPlays(next), 3);
  assert.equal(getEffectiveMaxDiscards(next), 3);
  assert.equal(next.playsLeft, 3);
  assert.equal(next.discardsLeft, 3);
  assert.equal(next.hand.length, 8);
});

test('Double Score toggles on/off and only doubles ONE played hand', () => {
  let state = createInitialTitleState();
  state.phase = 'playing';
  state.roundTarget = 100;
  state.inventory.double_score = true;
  state.hand = [
    std(10, 'spades'),
    std(10, 'hearts'),
    std(9, 'clubs'),
    std(9, 'diamonds'),
    std(2, 'clubs'),
    std(3, 'hearts'),
    std(4, 'diamonds'),
    std(5, 'clubs'),
  ];
  state.deck = [std(6, 'hearts'), std(7, 'clubs'), std(8, 'diamonds'), std(12, 'spades')];

  // Select Pair of 10s (base 10)
  state = toggleCardSelection(state, 'spades-10');
  state = toggleCardSelection(state, 'hearts-10');
  assert.equal(getLiveHandPreview(state)?.effectivePoints, 10);

  // Toggle Double Score ON -> preview doubles to 20
  state = toggleDoubleScore(state);
  assert.equal(state.doubleScoreArmed, true);
  assert.equal(getLiveHandPreview(state)?.effectivePoints, 20);

  // Toggle OFF -> preview returns to 10
  state = toggleDoubleScore(state);
  assert.equal(state.doubleScoreArmed, false);
  assert.equal(getLiveHandPreview(state)?.effectivePoints, 10);

  // Toggle ON and play -> doubles this hand only and consumes Double Score
  state = toggleDoubleScore(state);
  const play1 = applyPlayHand(state);
  assert.ok(play1);
  assert.equal(play1.effectivePoints, 20);
  assert.equal(play1.doubled, true);
  assert.equal(play1.state.inventory.double_score, false);
  assert.equal(play1.state.doubleScoreArmed, false);

  // Second hand is NOT doubled (Pair of 9s = base 10)
  let s2 = toggleCardSelection(play1.state, 'clubs-9');
  s2 = toggleCardSelection(s2, 'diamonds-9');
  const play2 = applyPlayHand(s2);
  assert.ok(play2);
  assert.equal(play2.effectivePoints, 10);
  assert.equal(play2.doubled, false);
});

test('Double Score armed without playing stays preserved in inventory when round ends', () => {
  const base = createInitialTitleState();
  base.phase = 'playing';
  base.inventory.double_score = true;
  base.doubleScoreArmed = true;
  base.roundScore = base.roundTarget;

  const shop = resolveEndOfRound(base);
  assert.equal(shop.phase, 'shop');
  assert.equal(shop.inventory.double_score, true);
  assert.equal(shop.doubleScoreArmed, false);
});

test('Pocket Points adds +25 immediately when activated from inventory', () => {
  const base = createInitialTitleState();
  base.phase = 'playing';
  base.roundScore = 10;
  base.totalScore = 10;
  base.inventory.pocket_points = true;

  const res = activateBonusItem(base, 'pocket_points');
  assert.ok(res);
  assert.equal(res.state.roundScore, 35);
  assert.equal(res.state.totalScore, 35);
  assert.equal(res.state.inventory.pocket_points, false);
});

test('Missing target without Shield triggers Game Over; with Shield saves run and clears Shield', () => {
  const base = createInitialTitleState();
  base.phase = 'playing';
  base.round = 2;
  base.roundTarget = 50;
  base.roundScore = 30;
  base.playsLeft = 0;

  const gameOverState = resolveEndOfRound(base);
  assert.equal(gameOverState.phase, 'gameover');

  const withShield = {
    ...base,
    inventory: { ...base.inventory, shield: true },
  };
  const savedState = resolveEndOfRound(withShield);
  assert.equal(savedState.phase, 'shop');
  assert.equal(savedState.inventory.shield, false);
  assert.equal(savedState.excessPoints, 0);
  assert.equal(savedState.shieldSavedThisRound, true);
  // Shield can now be purchased again in the shop
  savedState.excessPoints = 200;
  assert.equal(canPurchaseShopItem(savedState, 'shield'), true);
});

test('Extra Card drawing a Joker banks it and continues drawing the replacement card', () => {
  const base = createInitialTitleState();
  base.phase = 'playing';
  base.inventory.extra_card = true;
  base.hand = [
    std(2, 'spades'),
    std(3, 'hearts'),
    std(4, 'clubs'),
    std(5, 'diamonds'),
    std(6, 'spades'),
    std(7, 'hearts'),
    std(8, 'clubs'),
    std(9, 'diamonds'),
  ];
  base.deck = [std(14, 'hearts'), { id: 'joker-1', isJoker: true, jokerIndex: 1 }];

  const res = activateBonusItem(base, 'extra_card');
  assert.ok(res);
  assert.equal(res.state.hand.length, 9);
  assert.ok(res.state.bankedJoker);
  assert.equal(res.jokerEvents.includes('joker_banked'), true);
});

test('Playing a hand with armed Double Score and banked Joker doubles points and consumes both', () => {
  let state = createInitialTitleState();
  state.phase = 'playing';
  state.roundTarget = 50;
  state.inventory.double_score = true;
  state.doubleScoreArmed = true;
  state.bankedJoker = { id: 'joker-1', isJoker: true, jokerIndex: 1 };
  state.hand = [
    std(10, 'spades'),
    std(11, 'spades'),
    std(12, 'spades'),
    std(13, 'spades'),
    std(2, 'clubs'),
    std(3, 'hearts'),
    std(4, 'diamonds'),
    std(5, 'clubs'),
  ];
  state.deck = [std(6, 'hearts'), std(7, 'clubs'), std(8, 'diamonds'), std(9, 'spades')];

  state = toggleCardSelection(state, 'spades-10');
  state = toggleCardSelection(state, 'spades-11');
  state = toggleCardSelection(state, 'spades-12');
  state = toggleCardSelection(state, 'spades-13');
  state = toggleBankedJokerSelection(state);

  const play = applyPlayHand(state);
  assert.ok(play);
  assert.equal(play.evaluated.rank, 'royal_flush');
  assert.equal(play.evaluated.points, 150);
  assert.equal(play.effectivePoints, 300);
  assert.equal(play.state.bankedJoker, null);
  assert.equal(play.state.inventory.double_score, false);
  assert.equal(play.state.doubleScoreArmed, false);
});

test('Discarding replaces selected cards and decrements discardsLeft', () => {
  let state = createInitialTitleState();
  state.phase = 'playing';
  state.hand = [std(2, 'spades'), std(3, 'hearts'), std(4, 'clubs'), std(5, 'diamonds')];
  state.deck = [std(10, 'spades'), std(11, 'hearts')];
  state = toggleCardSelection(state, 'spades-2');
  state = toggleCardSelection(state, 'hearts-3');

  const res = applyDiscard(state);
  assert.ok(res);
  assert.equal(res.state.discardsLeft, 2);
  assert.equal(res.state.hand.length, 4);
  assert.equal(res.state.hand.some((c) => c.id === 'spades-10'), true);
  assert.equal(res.state.hand.some((c) => c.id === 'hearts-11'), true);
});
