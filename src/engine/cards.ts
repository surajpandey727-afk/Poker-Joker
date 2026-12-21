/** Cards are two-character strings: rank (23456789TJQKA) + suit (c d h s), e.g. "As", "Td". */
export const RANKS = '23456789TJQKA';
export const SUITS = 'cdhs';

export type Card = string;

export function newDeck(): Card[] {
  const deck: Card[] = [];
  for (const s of SUITS) for (const r of RANKS) deck.push(r + s);
  return deck;
}

/** Fisher–Yates shuffle driven by an injected uniform random integer source (secure on the server). */
export function shuffle(deck: Card[], randInt: (n: number) => number): Card[] {
  const d = deck.slice();
  for (let i = d.length - 1; i > 0; i--) {
    const j = randInt(i + 1);
    if (j < 0 || j > i || !Number.isInteger(j)) throw new Error('Random source returned an out-of-range value');
    [d[i], d[j]] = [d[j], d[i]];
  }
  return d;
}

export function rankValue(c: Card): number {
  return RANKS.indexOf(c[0]) + 2;
}

export function isValidCard(c: Card): boolean {
  return typeof c === 'string' && c.length === 2 && RANKS.includes(c[0]) && SUITS.includes(c[1]);
}
