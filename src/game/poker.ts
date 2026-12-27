import {
  Card,
  EvaluatedHand,
  HAND_SCORING_MAP,
  PokerHandRank,
  Rank,
  RANKS,
  Suit,
  SUITS,
  WildAssignment,
} from './types';

interface ConcreteCard {
  id: string;
  rank: Rank;
  suit: Suit;
}

/**
 * Checks if 5 ranks form a straight.
 * Handles Ace-low straight (A-2-3-4-5) returning highCard = 5.
 * Non-wrapping: Q-K-A-2-3 is NOT a straight.
 */
function getStraightHighRank(ranks: Rank[]): number | null {
  if (ranks.length !== 5) return null;
  const unique = Array.from(new Set(ranks)).sort((a, b) => a - b);
  if (unique.length !== 5) return null;

  // Standard consecutive straight (e.g. 2-3-4-5-6 .. 10-J-Q-K-A)
  if (unique[4] - unique[0] === 4) {
    return unique[4];
  }

  // Ace-low wheel: A(14), 2, 3, 4, 5
  if (
    unique[0] === 2 &&
    unique[1] === 3 &&
    unique[2] === 4 &&
    unique[3] === 5 &&
    unique[4] === 14
  ) {
    return 5;
  }

  return null;
}

function encodeTieBreaker(values: number[]): number {
  let result = 0;
  for (let i = 0; i < 5; i += 1) {
    result = result * 16 + (values[i] ?? 0);
  }
  return result;
}

/**
 * Evaluates 1..5 concrete (non-joker) cards according to Solo Solatro rules.
 * Flushes and Straights require a full 5 cards.
 */
function evaluateConcrete(cards: ConcreteCard[]): {
  rank: PokerHandRank;
  strength: number;
  tieBreaker: number;
  scoringCardIds: string[];
} {
  const n = cards.length;
  const ranks = cards.map((c) => c.rank);
  const suits = cards.map((c) => c.suit);

  // Rank counts
  const rankGroups = new Map<Rank, ConcreteCard[]>();
  for (const card of cards) {
    const bucket = rankGroups.get(card.rank);
    if (bucket) {
      bucket.push(card);
    } else {
      rankGroups.set(card.rank, [card]);
    }
  }

  const sortedGroups = Array.from(rankGroups.entries()).sort((a, b) => {
    if (b[1].length !== a[1].length) return b[1].length - a[1].length;
    return b[0] - a[0];
  });

  const isFlush = n === 5 && suits.every((s) => s === suits[0]);
  const straightHigh = getStraightHighRank(ranks);
  const isStraight = straightHigh !== null;

  // Royal Flush (10-J-Q-K-A suited)
  if (isFlush && straightHigh === 14) {
    return {
      rank: 'royal_flush',
      strength: HAND_SCORING_MAP.royal_flush.strength,
      tieBreaker: encodeTieBreaker([14]),
      scoringCardIds: cards.map((c) => c.id),
    };
  }

  // Straight Flush
  if (isFlush && isStraight && straightHigh !== null) {
    return {
      rank: 'straight_flush',
      strength: HAND_SCORING_MAP.straight_flush.strength,
      tieBreaker: encodeTieBreaker([straightHigh]),
      scoringCardIds: cards.map((c) => c.id),
    };
  }

  // Four of a Kind (note: 5-of-a-kind with a joker is not in the scoring table,
  // so count >= 4 maps cleanly to Four of a Kind).
  if (sortedGroups[0][1].length >= 4) {
    const quadRank = sortedGroups[0][0];
    const quadIds = sortedGroups[0][1].slice(0, 4).map((c) => c.id);
    const kickers = cards
      .filter((c) => !quadIds.includes(c.id))
      .map((c) => c.rank)
      .sort((a, b) => b - a);
    return {
      rank: 'four_of_a_kind',
      strength: HAND_SCORING_MAP.four_of_a_kind.strength,
      tieBreaker: encodeTieBreaker([quadRank, ...kickers]),
      scoringCardIds: quadIds,
    };
  }

  // Full House (3 + 2)
  if (sortedGroups[0][1].length === 3 && sortedGroups[1]?.[1].length >= 2) {
    return {
      rank: 'full_house',
      strength: HAND_SCORING_MAP.full_house.strength,
      tieBreaker: encodeTieBreaker([sortedGroups[0][0], sortedGroups[1][0]]),
      scoringCardIds: cards.map((c) => c.id),
    };
  }

  // Flush
  if (isFlush) {
    const descRanks = [...ranks].sort((a, b) => b - a);
    return {
      rank: 'flush',
      strength: HAND_SCORING_MAP.flush.strength,
      tieBreaker: encodeTieBreaker(descRanks),
      scoringCardIds: cards.map((c) => c.id),
    };
  }

  // Straight
  if (isStraight && straightHigh !== null) {
    return {
      rank: 'straight',
      strength: HAND_SCORING_MAP.straight.strength,
      tieBreaker: encodeTieBreaker([straightHigh]),
      scoringCardIds: cards.map((c) => c.id),
    };
  }

  // Three of a Kind
  if (sortedGroups[0][1].length === 3) {
    const tripRank = sortedGroups[0][0];
    const kickers = cards
      .filter((c) => c.rank !== tripRank)
      .map((c) => c.rank)
      .sort((a, b) => b - a);
    return {
      rank: 'three_of_a_kind',
      strength: HAND_SCORING_MAP.three_of_a_kind.strength,
      tieBreaker: encodeTieBreaker([tripRank, ...kickers]),
      scoringCardIds: sortedGroups[0][1].map((c) => c.id),
    };
  }

  // Two Pair
  if (sortedGroups[0][1].length === 2 && sortedGroups[1]?.[1].length === 2) {
    const highPair = sortedGroups[0][0];
    const lowPair = sortedGroups[1][0];
    const kicker = cards
      .filter((c) => c.rank !== highPair && c.rank !== lowPair)
      .map((c) => c.rank)
      .sort((a, b) => b - a);
    return {
      rank: 'two_pair',
      strength: HAND_SCORING_MAP.two_pair.strength,
      tieBreaker: encodeTieBreaker([highPair, lowPair, ...kicker]),
      scoringCardIds: [
        ...sortedGroups[0][1].map((c) => c.id),
        ...sortedGroups[1][1].map((c) => c.id),
      ],
    };
  }

  // Pair
  if (sortedGroups[0][1].length === 2) {
    const pairRank = sortedGroups[0][0];
    const kickers = cards
      .filter((c) => c.rank !== pairRank)
      .map((c) => c.rank)
      .sort((a, b) => b - a);
    return {
      rank: 'pair',
      strength: HAND_SCORING_MAP.pair.strength,
      tieBreaker: encodeTieBreaker([pairRank, ...kickers]),
      scoringCardIds: sortedGroups[0][1].map((c) => c.id),
    };
  }

  // High Card
  const descCards = [...cards].sort((a, b) => b.rank - a.rank);
  return {
    rank: 'high_card',
    strength: HAND_SCORING_MAP.high_card.strength,
    tieBreaker: encodeTieBreaker(descCards.map((c) => c.rank)),
    scoringCardIds: [descCards[0].id],
  };
}

/**
 * Evaluates 1..5 cards (including 0, 1, or 2 Joker wildcards) and returns
 * the highest possible Solo Solatro poker hand and optimal wild assignments.
 */
export function evaluatePokerHand(cards: Card[]): EvaluatedHand | null {
  if (cards.length === 0) return null;
  const limited = cards.slice(0, 5);

  const concrete: ConcreteCard[] = [];
  const jokers: Card[] = [];

  for (const card of limited) {
    if (card.isJoker) {
      jokers.push(card);
    } else {
      concrete.push({ id: card.id, rank: card.rank, suit: card.suit });
    }
  }

  if (jokers.length === 0) {
    const res = evaluateConcrete(concrete);
    const meta = HAND_SCORING_MAP[res.rank];
    return {
      rank: res.rank,
      label: meta.label,
      points: meta.points,
      strength: res.strength,
      tieBreaker: res.tieBreaker,
      scoringCardIds: res.scoringCardIds,
      wildAssignments: [],
    };
  }

  // Candidate suits: prefer suits present in concrete cards (plus fallback spades)
  // to avoid wasting time while guaranteeing flush/straight-flush optimality.
  const suitSet = new Set<Suit>(concrete.map((c) => c.suit));
  const candidateSuits: Suit[] = suitSet.size > 0 ? Array.from(suitSet) : ['spades'];
  // If we have 2 jokers and 3 concrete cards, any extra suit not in concrete cannot make a flush,
  // unless we have 0 concrete cards (then spades is optimal).
  // Wait: if someone plays 1 Joker + 1 card, spades vs hearts makes no difference for non-flush hands,
  // and matching the existing card's suit is cleanest. Let's include one non-matching suit only if needed?
  // Not needed for 5-card flush/straight-flush since matching suits always dominate.

  const jokerCandidates: { rank: Rank; suit: Suit }[] = [];
  for (const rank of RANKS) {
    for (const suit of candidateSuits) {
      jokerCandidates.push({ rank, suit });
    }
  }

  // To prevent degenerate duplicate concrete cards from looking confusing (preferring unique suit when making pairs/trips)
  const allPossibleSuits = SUITS;

  let bestRes: ReturnType<typeof evaluateConcrete> | null = null;
  let bestAssignments: WildAssignment[] = [];

  const search = (idx: number, currentConcrete: ConcreteCard[], currentAssignments: WildAssignment[]) => {
    if (idx === jokers.length) {
      const res = evaluateConcrete(currentConcrete);
      if (
        !bestRes ||
        res.strength > bestRes.strength ||
        (res.strength === bestRes.strength && res.tieBreaker > bestRes.tieBreaker)
      ) {
        bestRes = res;
        bestAssignments = [...currentAssignments];
      }
      return;
    }

    const joker = jokers[idx];
    // Fast path: if only 1..4 cards total, suit doesn't affect Flush (impossible < 5 cards),
    // so only pick a clean unused suit per rank.
    if (limited.length < 5) {
      for (const rank of RANKS) {
        const usedSuitsForRank = new Set(
          currentConcrete.filter((c) => c.rank === rank).map((c) => c.suit)
        );
        const suit = allPossibleSuits.find((s) => !usedSuitsForRank.has(s)) ?? 'spades';
        currentConcrete.push({ id: joker.id, rank, suit });
        currentAssignments.push({ cardId: joker.id, rank, suit });
        search(idx + 1, currentConcrete, currentAssignments);
        currentConcrete.pop();
        currentAssignments.pop();
      }
      return;
    }

    // Full 5-card hand: check all rank & candidate suit combinations
    for (const candidate of jokerCandidates) {
      // Avoid exact duplicate of an existing card unless all suits are taken (e.g. making Four of a Kind)
      currentConcrete.push({ id: joker.id, rank: candidate.rank, suit: candidate.suit });
      currentAssignments.push({ cardId: joker.id, rank: candidate.rank, suit: candidate.suit });
      search(idx + 1, currentConcrete, currentAssignments);
      currentConcrete.pop();
      currentAssignments.pop();
    }
  };

  search(0, concrete, []);

  // Refine wild assignment suit display so non-flush hands pick an unused suit for the assigned rank if possible
  const finalRes = bestRes!;
  const refinedAssignments = bestAssignments.map((assignment) => {
    const isFlushHand =
      finalRes.rank === 'flush' ||
      finalRes.rank === 'straight_flush' ||
      finalRes.rank === 'royal_flush';
    if (isFlushHand) return assignment;
    const usedSuitsForRank = new Set(
      concrete.filter((c) => c.rank === assignment.rank).map((c) => c.suit)
    );
    if (!usedSuitsForRank.has(assignment.suit)) return assignment;
    const alternate = SUITS.find((s) => !usedSuitsForRank.has(s));
    return alternate ? { ...assignment, suit: alternate } : assignment;
  });

  const meta = HAND_SCORING_MAP[finalRes.rank];
  return {
    rank: finalRes.rank,
    label: meta.label,
    points: meta.points,
    strength: finalRes.strength,
    tieBreaker: finalRes.tieBreaker,
    scoringCardIds: finalRes.scoringCardIds,
    wildAssignments: refinedAssignments,
  };
}
