import { describe, expect, it } from 'vitest';
import { evaluate } from '../src/engine/evaluator';
import { newDeck, shuffle } from '../src/engine/cards';
// @ts-expect-error no types
import pokersolver from 'pokersolver';
const { Hand: SolverHand } = pokersolver;

const name = (c: string) => evaluate(c.split(' ')).name;
const cmp = (a: string, b: string) => Math.sign(evaluate(a.split(' ')).score - evaluate(b.split(' ')).score);

describe('hand evaluator', () => {
  it('recognises all ten hand rankings', () => {
    expect(name('As Ks Qs Js Ts 2d 3c')).toBe('Royal flush');
    expect(name('9h 8h 7h 6h 5h Ad Ac')).toBe('Straight flush');
    expect(name('Ah 2h 3h 4h 5h Kd Kc')).toBe('Straight flush'); // steel wheel
    expect(name('7c 7d 7h 7s Kd 2c 3d')).toBe('Four of a kind');
    expect(name('Kc Kd Kh 7s 7d 2c 3d')).toBe('Full house');
    expect(name('2c 9c Jc Qc 5c Kd Kh')).toBe('Flush');
    expect(name('9d Tc Jh Qs Kd 2c 2d')).toBe('Straight');
    expect(name('As 2d 3c 4h 5s Kd Qh')).toBe('Straight'); // wheel
    expect(name('Qs Qd Qc 2h 5s 9d Jh')).toBe('Three of a kind');
    expect(name('Qs Qd 5c 5h 2s 9d Jh')).toBe('Two pair');
    expect(name('Qs Qd 3c 5h 2s 9d Jh')).toBe('One pair');
    expect(name('As Qd 3c 5h 2s 9d Jh')).toBe('High card');
  });

  it('orders hands and kickers correctly', () => {
    expect(cmp('As Ad Kc Qh Jd 3s 2c', 'As Ad Kc Qh Td 3s 2c')).toBe(1); // kicker
    expect(cmp('Ah 2h 3h 4h 5h', '2c 3c 4c 5c 6c')).toBe(-1); // steel wheel < 6-high SF
    expect(cmp('As 2d 3c 4h 5s', '2s 3d 4c 5h 6s')).toBe(-1); // wheel is lowest straight
    expect(cmp('Kc Kd Kh 2s 2d', 'Qc Qd Qh As Ad')).toBe(1); // trips decide full house
    expect(cmp('Ks Kd 3c 3h As', 'Ks Kd 3c 3h Qs')).toBe(1); // two pair kicker
    expect(cmp('2c 3c 4c 5c 7c', '2d 3d 4d 5d 7d')).toBe(0); // exact tie
  });

  it('plays the board when it is best (tie)', () => {
    const board = 'As Ks Qs Js Ts'.split(' ');
    expect(evaluate([...board, '2c', '3d']).score).toBe(evaluate([...board, '4h', '5h']).score);
  });

  it('rejects duplicate or invalid cards', () => {
    expect(() => evaluate('As As Kd Qd Jd'.split(' '))).toThrow();
    expect(() => evaluate('Zz As Kd Qd Jd'.split(' '))).toThrow();
  });

  it('agrees with an independent evaluator on 3,000 random 7-card match-ups', () => {
    let seed = 12345;
    const rnd = (n: number) => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed % n;
    };
    for (let i = 0; i < 3000; i++) {
      const d = shuffle(newDeck(), rnd);
      const board = d.slice(0, 5);
      const a = [...d.slice(5, 7), ...board];
      const b = [...d.slice(7, 9), ...board];
      const ours = Math.sign(evaluate(a).score - evaluate(b).score);
      const ha = SolverHand.solve(a);
      const hb = SolverHand.solve(b);
      const winners = SolverHand.winners([ha, hb]);
      const theirs = winners.length === 2 ? 0 : winners[0] === ha ? 1 : -1;
      expect(ours, `${a.join(' ')} vs ${b.join(' ')}`).toBe(theirs);
    }
  });
});
