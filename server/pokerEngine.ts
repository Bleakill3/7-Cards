import crypto from 'crypto';

export interface Card {
  id: string;
  rank: number;
  suit: 's' | 'h' | 'd' | 'c';
  sym: string;
  color: 'black' | 'red';
  label: string;
}

export interface HandEvalResult {
  score: number[];
  name: string;
  cards: Card[];
}

const SUITS: ReadonlyArray<{ code: Card['suit']; sym: string; color: Card['color'] }> = [
  { code: 's', sym: '♠', color: 'black' },
  { code: 'h', sym: '♥', color: 'red' },
  { code: 'd', sym: '♦', color: 'red' },
  { code: 'c', sym: '♣', color: 'black' },
];

const RANK_LABELS: Record<number, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8',
  9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A',
};

const RANK_NAMES: Record<number, string> = {
  2: '2s', 3: '3s', 4: '4s', 5: '5s', 6: '6s', 7: '7s', 8: '8s',
  9: '9s', 10: '10s', 11: 'Jacks', 12: 'Queens', 13: 'Kings', 14: 'Aces',
};

const RANK_SING: Record<number, string> = {
  2: '2', 3: '3', 4: '4', 5: '5', 6: '6', 7: '7', 8: '8',
  9: '9', 10: '10', 11: 'Jack', 12: 'Queen', 13: 'King', 14: 'Ace',
};

export const HAND_CATEGORIES: readonly string[] = [
  'High Card',
  'Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
  'Royal Flush',
];

export function createDeck(): Card[] {
  const deck: Card[] = [];
  let id = 0;
  for (const s of SUITS) {
    for (let r = 2; r <= 14; r++) {
      deck.push({
        id: `c_${id++}_${r}${s.code}`,
        rank: r,
        suit: s.code,
        sym: s.sym,
        color: s.color,
        label: RANK_LABELS[r],
      });
    }
  }
  for (let i = deck.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function combos<T>(arr: T[], k: number): T[][] {
  const res: T[][] = [];
  const n = arr.length;
  if (k > n || k < 0) return res;
  function bt(start: number, cur: T[]) {
    if (cur.length === k) {
      res.push(cur.slice());
      return;
    }
    for (let i = start; i <= n - (k - cur.length); i++) {
      cur.push(arr[i]);
      bt(i + 1, cur);
      cur.pop();
    }
  }
  bt(0, []);
  return res;
}

export function compareScore(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const diff = (a[i] || 0) - (b[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

export function evaluate5(cards: Card[]): HandEvalResult {
  const ranks = cards.map((c) => c.rank).sort((a, b) => b - a);
  const isFlush = cards.every((c) => c.suit === cards[0].suit);

  let isStraight = false;
  let straightHigh = 0;
  const unique = [...new Set(ranks)];
  if (unique.length === 5) {
    if (unique[0] - unique[4] === 4) {
      isStraight = true;
      straightHigh = unique[0];
    } else if (unique[0] === 14 && unique[1] === 5 && unique[2] === 4 && unique[3] === 3 && unique[4] === 2) {
      isStraight = true;
      straightHigh = 5;
    }
  }

  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) || 0) + 1);
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);

  if (isStraight && isFlush) {
    return {
      score: [8, straightHigh],
      name: straightHigh === 14 ? 'Royal Flush' : `Straight Flush (${RANK_SING[straightHigh]}-high)`,
      cards,
    };
  }
  if (groups[0][1] === 4) {
    return {
      score: [7, groups[0][0], groups[1][0]],
      name: `Four of a Kind (${RANK_NAMES[groups[0][0]]})`,
      cards,
    };
  }
  if (groups[0][1] === 3 && groups[1][1] === 2) {
    return {
      score: [6, groups[0][0], groups[1][0]],
      name: `Full House (${RANK_NAMES[groups[0][0]]} over ${RANK_NAMES[groups[1][0]]})`,
      cards,
    };
  }
  if (isFlush) {
    return {
      score: [5, ...ranks],
      name: `Flush (${RANK_SING[ranks[0]]}-high)`,
      cards,
    };
  }
  if (isStraight) {
    return {
      score: [4, straightHigh],
      name: `Straight (${RANK_SING[straightHigh]}-high)`,
      cards,
    };
  }
  if (groups[0][1] === 3) {
    return {
      score: [3, groups[0][0], ...groups.slice(1).map((g) => g[0])],
      name: `Three of a Kind (${RANK_NAMES[groups[0][0]]})`,
      cards,
    };
  }
  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const highP = Math.max(groups[0][0], groups[1][0]);
    const lowP = Math.min(groups[0][0], groups[1][0]);
    return {
      score: [2, highP, lowP, groups[2][0]],
      name: `Two Pair (${RANK_NAMES[highP]} & ${RANK_NAMES[lowP]})`,
      cards,
    };
  }
  if (groups[0][1] === 2) {
    return {
      score: [1, groups[0][0], ...groups.slice(1).map((g) => g[0])],
      name: `Pair of ${RANK_NAMES[groups[0][0]]}`,
      cards,
    };
  }
  return {
    score: [0, ...ranks],
    name: `${RANK_SING[ranks[0]]} High`,
    cards,
  };
}

export function bestHandFromPool(cards: Card[]): HandEvalResult | null {
  let best: HandEvalResult | null = null;
  for (const s of combos(cards, 5)) {
    const ev = evaluate5(s);
    if (!best || compareScore(ev.score, best.score) > 0) best = ev;
  }
  return best;
}

export function bestOmahaHand(hole4: Card[], board5: Card[]): HandEvalResult | null {
  if (board5.length < 3 || hole4.length < 2) return null;
  let best: HandEvalResult | null = null;
  for (const h of combos(hole4, 2)) {
    for (const b of combos(board5, 3)) {
      const ev = evaluate5([...h, ...b]);
      if (!best || compareScore(ev.score, best.score) > 0) best = ev;
    }
  }
  return best;
}

export function handCategoryName(ev: HandEvalResult | null): string {
  if (!ev) return 'High Card';
  const c = ev.score[0];
  if (c === 8) return ev.score[1] === 14 ? 'Royal Flush' : 'Straight Flush';
  return HAND_CATEGORIES[c] || 'High Card';
}
