import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluatePokerHand } from './poker';
import { Card, Rank, Suit } from './types';

function c(rank: Rank, suit: Suit): Card {
  return { id: `${suit}-${rank}`, isJoker: false, rank, suit };
}

function j(index: 1 | 2 = 1): Card {
  return { id: `joker-${index}`, isJoker: true, jokerIndex: index };
}

test('High Card (5)', () => {
  const res = evaluatePokerHand([c(14, 'spades'), c(9, 'hearts'), c(7, 'clubs'), c(4, 'diamonds'), c(2, 'spades')]);
  assert.ok(res);
  assert.equal(res.rank, 'high_card');
  assert.equal(res.points, 5);
});

test('Pair (10)', () => {
  const res = evaluatePokerHand([c(10, 'spades'), c(10, 'hearts'), c(7, 'clubs'), c(4, 'diamonds'), c(2, 'spades')]);
  assert.ok(res);
  assert.equal(res.rank, 'pair');
  assert.equal(res.points, 10);
});

test('Two Pair (20)', () => {
  const res = evaluatePokerHand([c(12, 'spades'), c(12, 'hearts'), c(5, 'clubs'), c(5, 'diamonds'), c(2, 'spades')]);
  assert.ok(res);
  assert.equal(res.rank, 'two_pair');
  assert.equal(res.points, 20);
});

test('Three of a Kind (30)', () => {
  const res = evaluatePokerHand([c(8, 'spades'), c(8, 'hearts'), c(8, 'clubs'), c(4, 'diamonds'), c(2, 'spades')]);
  assert.ok(res);
  assert.equal(res.rank, 'three_of_a_kind');
  assert.equal(res.points, 30);
});

test('Standard Straight (40)', () => {
  const res = evaluatePokerHand([c(6, 'spades'), c(7, 'hearts'), c(8, 'clubs'), c(9, 'diamonds'), c(10, 'spades')]);
  assert.ok(res);
  assert.equal(res.rank, 'straight');
  assert.equal(res.points, 40);
});

test('Ace-low Straight A-2-3-4-5 (40)', () => {
  const res = evaluatePokerHand([c(14, 'spades'), c(2, 'hearts'), c(3, 'clubs'), c(4, 'diamonds'), c(5, 'spades')]);
  assert.ok(res);
  assert.equal(res.rank, 'straight');
  assert.equal(res.points, 40);
});

test('Non-wrapping Q-K-A-2-3 is NOT a straight', () => {
  const res = evaluatePokerHand([c(12, 'spades'), c(13, 'hearts'), c(14, 'clubs'), c(2, 'diamonds'), c(3, 'spades')]);
  assert.ok(res);
  assert.equal(res.rank, 'high_card');
  assert.equal(res.points, 5);
});

test('Flush (50)', () => {
  const res = evaluatePokerHand([c(14, 'hearts'), c(10, 'hearts'), c(7, 'hearts'), c(4, 'hearts'), c(2, 'hearts')]);
  assert.ok(res);
  assert.equal(res.rank, 'flush');
  assert.equal(res.points, 50);
});

test('Full House (60)', () => {
  const res = evaluatePokerHand([c(11, 'spades'), c(11, 'hearts'), c(11, 'clubs'), c(3, 'diamonds'), c(3, 'spades')]);
  assert.ok(res);
  assert.equal(res.rank, 'full_house');
  assert.equal(res.points, 60);
});

test('Four of a Kind (100)', () => {
  const res = evaluatePokerHand([c(9, 'spades'), c(9, 'hearts'), c(9, 'clubs'), c(9, 'diamonds'), c(14, 'spades')]);
  assert.ok(res);
  assert.equal(res.rank, 'four_of_a_kind');
  assert.equal(res.points, 100);
});

test('Straight Flush (125) and Ace-low Straight Flush', () => {
  const res1 = evaluatePokerHand([c(5, 'clubs'), c(6, 'clubs'), c(7, 'clubs'), c(8, 'clubs'), c(9, 'clubs')]);
  assert.ok(res1);
  assert.equal(res1.rank, 'straight_flush');
  assert.equal(res1.points, 125);

  const res2 = evaluatePokerHand([c(14, 'diamonds'), c(2, 'diamonds'), c(3, 'diamonds'), c(4, 'diamonds'), c(5, 'diamonds')]);
  assert.ok(res2);
  assert.equal(res2.rank, 'straight_flush');
  assert.equal(res2.points, 125);
});

test('Royal Flush (150)', () => {
  const res = evaluatePokerHand([c(10, 'spades'), c(11, 'spades'), c(12, 'spades'), c(13, 'spades'), c(14, 'spades')]);
  assert.ok(res);
  assert.equal(res.rank, 'royal_flush');
  assert.equal(res.points, 150);
});

test('Fewer than 5 cards cannot make Straight or Flush', () => {
  const fourFlush = evaluatePokerHand([c(14, 'hearts'), c(12, 'hearts'), c(9, 'hearts'), c(4, 'hearts')]);
  assert.ok(fourFlush);
  assert.equal(fourFlush.rank, 'high_card');
  assert.equal(fourFlush.points, 5);

  const fourStraight = evaluatePokerHand([c(5, 'spades'), c(6, 'hearts'), c(7, 'clubs'), c(8, 'diamonds')]);
  assert.ok(fourStraight);
  assert.equal(fourStraight.rank, 'high_card');
  assert.equal(fourStraight.points, 5);
});

test('Joker completes Royal Flush (150)', () => {
  const res = evaluatePokerHand([c(10, 'hearts'), c(11, 'hearts'), c(13, 'hearts'), c(14, 'hearts'), j(1)]);
  assert.ok(res);
  assert.equal(res.rank, 'royal_flush');
  assert.equal(res.points, 150);
  assert.equal(res.wildAssignments.length, 1);
  assert.equal(res.wildAssignments[0].rank, 12);
  assert.equal(res.wildAssignments[0].suit, 'hearts');
});

test('Joker completes Ace-low Straight Flush (125)', () => {
  const res = evaluatePokerHand([c(14, 'clubs'), c(2, 'clubs'), c(4, 'clubs'), c(5, 'clubs'), j(1)]);
  assert.ok(res);
  assert.equal(res.rank, 'straight_flush');
  assert.equal(res.points, 125);
  assert.equal(res.wildAssignments[0].rank, 3);
  assert.equal(res.wildAssignments[0].suit, 'clubs');
});

test('Joker completes Four of a Kind (100) from Three of a Kind', () => {
  const res = evaluatePokerHand([c(7, 'spades'), c(7, 'hearts'), c(7, 'clubs'), c(2, 'diamonds'), j(1)]);
  assert.ok(res);
  assert.equal(res.rank, 'four_of_a_kind');
  assert.equal(res.points, 100);
});

test('Joker completes Full House (60) from Two Pair', () => {
  const res = evaluatePokerHand([c(13, 'spades'), c(13, 'hearts'), c(6, 'clubs'), c(6, 'diamonds'), j(1)]);
  assert.ok(res);
  assert.equal(res.rank, 'full_house');
  assert.equal(res.points, 60);
  assert.equal(res.wildAssignments[0].rank, 13);
});

test('Joker completes Ace-low Straight (40) from mixed suits', () => {
  const res = evaluatePokerHand([c(14, 'spades'), c(2, 'hearts'), c(3, 'clubs'), c(5, 'diamonds'), j(1)]);
  assert.ok(res);
  assert.equal(res.rank, 'straight');
  assert.equal(res.points, 40);
  assert.equal(res.wildAssignments[0].rank, 4);
});

test('Joker with single card yields Pair (10)', () => {
  const res = evaluatePokerHand([c(14, 'spades'), j(1)]);
  assert.ok(res);
  assert.equal(res.rank, 'pair');
  assert.equal(res.points, 10);
});

test('Joker alone yields High Card Ace (5)', () => {
  const res = evaluatePokerHand([j(1)]);
  assert.ok(res);
  assert.equal(res.rank, 'high_card');
  assert.equal(res.points, 5);
  assert.equal(res.wildAssignments[0].rank, 14);
});
