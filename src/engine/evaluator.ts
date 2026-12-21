import { Card, rankValue, isValidCard } from './cards';

export const HAND_NAMES = [
  'High card',
  'One pair',
  'Two pair',
  'Three of a kind',
  'Straight',
  'Flush',
  'Full house',
  'Four of a kind',
  'Straight flush',
  'Royal flush',
] as const;

export interface HandValue {
  /** Higher is better. Equal scores are exact ties. */
  score: number;
  category: number;
  name: string;
  best: Card[];
}

const BASE = 15;

function pack(category: number, kickers: number[]): number {
  let s = category;
  for (let i = 0; i < 5; i++) s = s * BASE + (kickers[i] ?? 0);
  return s;
}

/** Evaluate exactly five cards. */
export function evaluate5(cards: Card[]): HandValue {
  if (cards.length !== 5) throw new Error('evaluate5 needs 5 cards');
  const ranks = cards.map(rankValue).sort((a, b) => b - a);
  const suits = cards.map((c) => c[1]);
  const flush = suits.every((s) => s === suits[0]);

  const uniq = [...new Set(ranks)];
  let straightHigh = 0;
  if (uniq.length === 5) {
    if (uniq[0] - uniq[4] === 4) straightHigh = uniq[0];
    else if (uniq[0] === 14 && uniq[1] === 5 && uniq[4] === 2) straightHigh = 5; // wheel A-2-3-4-5
  }

  const counts = new Map<number, number>();
  for (const r of ranks) counts.set(r, (counts.get(r) ?? 0) + 1);
  // groups sorted by count desc, then rank desc
  const groups = [...counts.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const ordered = groups.map((g) => g[0]);

  let category: number;
  let kickers: number[];
  if (straightHigh && flush) {
    category = straightHigh === 14 ? 9 : 8;
    kickers = [straightHigh];
  } else if (groups[0][1] === 4) {
    category = 7;
    kickers = ordered;
  } else if (groups[0][1] === 3 && groups[1][1] === 2) {
    category = 6;
    kickers = ordered;
  } else if (flush) {
    category = 5;
    kickers = ranks;
  } else if (straightHigh) {
    category = 4;
    kickers = [straightHigh];
  } else if (groups[0][1] === 3) {
    category = 3;
    kickers = ordered;
  } else if (groups[0][1] === 2 && groups[1][1] === 2) {
    category = 2;
    kickers = ordered;
  } else if (groups[0][1] === 2) {
    category = 1;
    kickers = ordered;
  } else {
    category = 0;
    kickers = ranks;
  }
  return { score: pack(category, kickers), category, name: HAND_NAMES[category], best: cards.slice() };
}

/** Best five-card hand from 5–7 cards. */
export function evaluate(cards: Card[]): HandValue {
  if (cards.length < 5 || cards.length > 7) throw new Error('evaluate needs 5 to 7 cards');
  if (!cards.every(isValidCard)) throw new Error('Invalid card');
  if (new Set(cards).size !== cards.length) throw new Error('Duplicate card');
  let best: HandValue | null = null;
  const n = cards.length;
  for (let a = 0; a < n; a++)
    for (let b = a + 1; b < n; b++)
      for (let c = b + 1; c < n; c++)
        for (let d = c + 1; d < n; d++)
          for (let e = d + 1; e < n; e++) {
            const v = evaluate5([cards[a], cards[b], cards[c], cards[d], cards[e]]);
            if (!best || v.score > best.score) best = v;
          }
  return best!;
}
