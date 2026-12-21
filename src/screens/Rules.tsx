import type { ReactNode } from 'react';

function Step({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <div className="flex gap-4">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-gold/50 font-display text-xl font-bold text-gold">{n}</div>
      <div>
        <div className="text-lg font-semibold">{title}</div>
        <div className="mt-1 text-base leading-relaxed text-ivory/80">{children}</div>
      </div>
    </div>
  );
}

export function HowToPlay() {
  return (
    <div className="grid gap-5 pb-2">
      <Step n={1} title="One person creates the table">
        Tap <b>Create a table</b>, pick the starting chips and blinds, then tap <b>Share table</b>. The creator is not in charge; everyone has the same controls.
      </Step>
      <Step n={2} title="Everyone joins on their own phone">
        Tap <b>Join a table</b> and type the six-letter code (or open the shared link) and your name. Up to eight players.
      </Step>
      <Step n={3} title="Anyone taps Deal">
        With two or more players seated, anyone can deal. The app moves the dealer button and takes the blinds automatically.
      </Step>
      <Step n={4} title="When it's your turn, your phone lights up">
        Big buttons show what you can do: <b>Fold</b>, <b>Check</b>, <b>Call</b>, <b>Bet</b>, <b>Raise</b> or <b>All-in</b>. The app only lets you make legal moves.
      </Step>
      <Step n={5} title="The app does the maths">
        It deals the cards, works out the winner, splits pots and side pots, and pays out. Everyone sees the same balances live.
      </Step>
      <Step n={6} title="Lost signal? No problem">
        Your seat and chips are kept. Open the app again and you are straight back in. Moving to a new phone? Use your <b>seat PIN</b> shown in the menu.
      </Step>
    </div>
  );
}

const RANKINGS: [string, string, string][] = [
  ['Royal flush', 'A K Q J 10, all one suit', 'A♠ K♠ Q♠ J♠ 10♠'],
  ['Straight flush', 'Five in a row, one suit', '9♥ 8♥ 7♥ 6♥ 5♥'],
  ['Four of a kind', 'Four cards of one rank', '7♣ 7♦ 7♥ 7♠'],
  ['Full house', 'Three of a kind plus a pair', 'K K K 4 4'],
  ['Flush', 'Any five of one suit', 'A♦ J♦ 8♦ 4♦ 2♦'],
  ['Straight', 'Five in a row, mixed suits', '10 9 8 7 6'],
  ['Three of a kind', 'Three cards of one rank', 'Q Q Q'],
  ['Two pair', 'Two different pairs', 'J J 5 5'],
  ['One pair', 'Two cards of one rank', '10 10'],
  ['High card', 'None of the above', 'A high'],
];

export function Rules() {
  return (
    <div className="grid gap-6 pb-2 text-base leading-relaxed text-ivory/85">
      <section>
        <h3 className="label mb-2">The aim</h3>
        <p>Win chips by having the best five-card hand at the end, or by making everyone else fold. You use your two private cards plus the five shared cards in the middle.</p>
      </section>
      <section>
        <h3 className="label mb-2">A hand, step by step</h3>
        <ol className="list-decimal space-y-1 pl-5">
          <li>The two players left of the dealer post the <b>small blind</b> and <b>big blind</b>.</li>
          <li>Everyone gets two private cards. Betting starts left of the big blind (<b>pre-flop</b>).</li>
          <li>Three shared cards: the <b>flop</b>. Betting round.</li>
          <li>A fourth card: the <b>turn</b>. Betting round.</li>
          <li>A fifth card: the <b>river</b>. Final betting round.</li>
          <li><b>Showdown</b>: best hand wins. Ties split the pot.</li>
        </ol>
      </section>
      <section>
        <h3 className="label mb-2">Your choices</h3>
        <ul className="space-y-1">
          <li><b>Check</b>: pass without betting (only if nobody has bet).</li>
          <li><b>Call</b>: match the current bet.</li>
          <li><b>Bet / Raise</b>: put in more. A raise must be at least as big as the last raise.</li>
          <li><b>Fold</b>: give up this hand. You keep your remaining chips.</li>
          <li><b>All-in</b>: put in all your chips. You can only win as much from each player as you put in; the rest goes to a <b>side pot</b>.</li>
        </ul>
      </section>
      <section>
        <h3 className="label mb-2">Hand rankings (best first)</h3>
        <div className="grid gap-2">
          {RANKINGS.map(([name, desc, ex], i) => (
            <div key={name} className="inset flex items-center gap-3 rounded-xl px-3 py-2.5">
              <div className="w-6 text-center font-display text-lg font-bold text-gold">{i + 1}</div>
              <div className="flex-1">
                <div className="font-semibold text-ivory">{name}</div>
                <div className="text-sm text-mute">{desc}</div>
              </div>
              <div className="font-mono text-sm text-ivory/70">{ex}</div>
            </div>
          ))}
        </div>
      </section>
      <section>
        <h3 className="label mb-2">Heads-up (two players)</h3>
        <p>The dealer posts the small blind and acts first before the flop, then last on every later round.</p>
      </section>
    </div>
  );
}
