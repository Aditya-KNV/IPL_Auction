import React, { useEffect, useLayoutEffect, useState } from 'react';

// A hands-on tour for people who have just signed up. It asks first; "No thanks",
// Skip or Esc ends it for good. It points at the real buttons (tap the glowing one
// to carry on) and has two little practice games: a pretend bid and a pretend vote.
const KEY = 'ipl_tour';
const mark = (userId, value) => { try { localStorage.setItem(KEY, JSON.stringify({ userId: String(userId), value })); } catch { /* ignore */ } };
export const queueTour = (userId) => mark(userId, 'pending');
const wantsTour = (userId) => {
  try { const s = JSON.parse(localStorage.getItem(KEY)); return s?.value === 'pending' && s.userId === String(userId); } catch { return false; }
};

// kind 'point': glow a real button, wait for the tap. 'bid' / 'vote': a practice game.
const STEPS = [
  { kind: 'ask', title: 'Want a 1-minute hands-on tour?', body: 'You will tap real buttons and try a pretend bid and a pretend vote. Most of it is about Rankings, where the winner is decided.' },
  { kind: 'point', target: 'Auction', tab: 'Auction', title: 'Tap “Auction”', body: 'This is where players are sold, live.' },
  { kind: 'bid' },
  { kind: 'point', target: 'Trades', tab: 'Trades', title: 'Tap “Trades”', body: 'Swap players, or players plus money, with other owners. Offers wait here for your answer.' },
  { kind: 'point', target: 'Rankings', tab: 'Rankings', title: 'Now the big one: tap “Rankings”', body: 'When the squads are built, this tab decides who wins.' },
  { kind: 'point', target: 'rank-machine', title: 'Tap “Machine ranking”', body: 'The app picks each team’s best 12 and scores them out of 100. The highest score wins.' },
  { kind: 'point', target: 'rank-manual', title: 'Now tap “Manual ranking”', body: 'You pick your own 11 starters and 4 subs, then every owner votes on the best team.' },
  { kind: 'vote' },
  { kind: 'end' },
];

const Card = ({ children, place }) => (
  <div className={`pointer-events-none fixed inset-x-0 z-[81] flex justify-center px-4 ${place === 'top' ? 'top-[64px]' : 'bottom-[76px] md:bottom-6'}`}>
    <div role="dialog" aria-label="Site tour" className="pointer-events-auto w-full max-w-md animate-fade-in border-2 border-white bg-[#000] p-5 text-[#fff] shadow-[0_12px_40px_rgba(0,0,0,0.9)]">{children}</div>
  </div>
);

const Dots = ({ i }) => (
  <div className="mb-2 flex gap-1.5" aria-hidden="true">
    {STEPS.slice(1).map((_, n) => <span key={n} className={`h-1.5 flex-1 rounded-full ${n + 1 <= i ? 'bg-[#FFD54A]' : 'bg-white/25'}`} />)}
  </div>
);

// Pretend lot: tap Bid, a rival raises, win the player.
function BidGame({ onDone }) {
  const [bid, setBid] = useState(2);
  const [leader, setLeader] = useState('Nobody yet');
  const [left, setLeft] = useState(8);
  const [won, setWon] = useState(false);
  useEffect(() => {
    if (won) return undefined;
    const t = setInterval(() => setLeft((s) => {
      if (s <= 1) { setWon(true); return 0; }
      return s - 1;
    }), 1000);
    return () => clearInterval(t);
  }, [won]);
  const [rounds, setRounds] = useState(0);
  const press = () => {
    if (won || leader === 'You') return;
    const mine = leader === 'Nobody yet' ? 2 : +(bid + 0.25).toFixed(2);
    setBid(mine); setLeader('You'); setLeft(8); setRounds((r) => r + 1);
    if (rounds + 1 >= 3) { setTimeout(() => setWon(true), 900); return; } // three bids in: you win it
    setTimeout(() => { setBid(+(mine + 0.25).toFixed(2)); setLeader('Rival team'); setLeft(8); }, 1400);
  };
  return (
    <>
      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-[#FFD54A]">Practice lot (pretend)</p>
      <h2 className="font-bebas text-3xl uppercase leading-tight">Virat Practice</h2>
      <div className="mt-2 flex items-center justify-between border-2 border-white p-3">
        <span className="font-mono text-3xl font-black text-[#FFD54A]">₹{bid.toFixed(2).replace(/\.?0+$/, '')} Cr</span>
        <span className="text-sm font-bold">{leader}</span>
        <span className={`font-mono text-2xl font-black ${left <= 3 && !won ? 'animate-pulse text-[#FF7A66]' : ''}`}>{won ? '🔨' : `${left}s`}</span>
      </div>
      {won ? (
        <>
          <p className="mt-3 text-base font-bold">{leader === 'You' ? 'SOLD to you! 🎉' : 'Sold to the rival. Next time, bid faster!'} In a real auction the player joins your squad and the price leaves your purse.</p>
          <button type="button" onClick={onDone} className="mt-3 h-10 w-full border-2 border-white bg-neon font-extrabold text-black">Continue</button>
        </>
      ) : (
        <>
          <p className="mt-3 text-base">Tap <b>Bid</b> to take the lead. Each bid resets the clock. The highest bid when it reaches 0 wins.</p>
          <button type="button" onClick={press} disabled={leader === 'You'} className="mt-3 h-12 w-full border-2 border-white bg-neon text-lg font-extrabold text-black disabled:opacity-50">
            {leader === 'You' ? 'You lead… wait for the rival' : 'Bid'}
          </button>
        </>
      )}
    </>
  );
}

// Pretend vote: rank three line-ups 1st, 2nd, 3rd; the best average place wins.
const LINEUPS = [{ n: 'Team Alpha', s: 'Two star batters, thin bowling' }, { n: 'Team Bravo', s: 'Balanced: bat, ball and a keeper' }, { n: 'Team Charlie', s: 'Great bowlers, weak top order' }];
function VoteGame({ onDone }) {
  const [order, setOrder] = useState([]);
  const pick = (n) => { if (!order.includes(n)) setOrder([...order, n]); };
  const done = order.length === LINEUPS.length;
  return (
    <>
      <p className="mb-1 text-xs font-bold uppercase tracking-wider text-[#FFD54A]">Practice vote (pretend)</p>
      <h2 className="font-bebas text-3xl uppercase leading-tight">Rank them: best first</h2>
      <p className="mt-1 text-base">Tap the line-ups in the order you rate them. Every owner does this, and the <b>lowest average place wins</b>.</p>
      <div className="mt-3 grid gap-2">
        {LINEUPS.map((l) => {
          const place = order.indexOf(l.n) + 1;
          return (
            <button key={l.n} type="button" onClick={() => pick(l.n)} disabled={place > 0}
              className={`flex items-center gap-3 border-2 border-white px-3 py-2 text-left ${place ? 'bg-neon text-black' : 'hover:bg-white/10'}`}>
              <span className="font-bebas flex h-9 w-9 flex-shrink-0 items-center justify-center border-2 border-current text-2xl">{place || '?'}</span>
              <span><span className="block font-extrabold">{l.n}</span><span className="block text-sm opacity-80">{l.s}</span></span>
            </button>
          );
        })}
      </div>
      {done ? (
        <>
          <p className="mt-3 text-base font-bold">Nice. {order[0]} gets your best place. With everyone’s votes added up, the team with the lowest average place takes the title.</p>
          <button type="button" onClick={onDone} className="mt-3 h-10 w-full border-2 border-white bg-neon font-extrabold text-black">Finish</button>
        </>
      ) : <button type="button" onClick={() => setOrder([])} className="mt-3 text-sm font-bold underline">Start over</button>}
    </>
  );
}

// The glowing ring around a real button, found by its data-tour name.
const useTarget = (name) => {
  const [rect, setRect] = useState(null);
  useLayoutEffect(() => {
    if (!name) { setRect(null); return undefined; }
    const find = () => {
      const el = [...document.querySelectorAll(`[data-tour="${name}"]`)].find((e) => e.offsetParent !== null || e.getClientRects().length);
      if (!el) return setRect(null);
      const r = el.getBoundingClientRect();
      if (r.width === 0) return setRect(null);
      setRect({ x: r.left, y: r.top, w: r.width, h: r.height });
    };
    find();
    const id = setInterval(find, 250);
    window.addEventListener('resize', find);
    return () => { clearInterval(id); window.removeEventListener('resize', find); };
  }, [name]);
  return rect;
};

export default function SiteTour({ userId, onGo }) {
  const [on, setOn] = useState(() => userId != null && wantsTour(userId));
  const [i, setI] = useState(0);
  const step = STEPS[i];
  const end = () => { mark(userId, 'done'); setOn(false); };
  const next = () => setI((n) => Math.min(n + 1, STEPS.length - 1));
  const rect = useTarget(on && step.kind === 'point' ? step.target : null);

  useEffect(() => {
    if (!on) return undefined;
    const key = (e) => { if (e.key === 'Escape') end(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  // Tapping the glowing button itself carries the tour on.
  useEffect(() => {
    if (!on || step.kind !== 'point') return undefined;
    const tap = (e) => {
      if (e.target.closest?.(`[data-tour="${step.target}"]`)) { setTimeout(next, 150); return; }
      if (e.target.closest?.('[role="dialog"]')) return;
      // A tap anywhere else on the dimmed page skips this step (and does nothing else).
      e.preventDefault(); e.stopPropagation(); if (step.tab) onGo(step.tab); next();
    };
    document.addEventListener('click', tap, true);
    return () => document.removeEventListener('click', tap, true);
  }, [on, i]);

  // Games and the ending sit over the right tab.
  useEffect(() => { if (on && step.kind === 'bid') onGo('Auction'); if (on && step.kind === 'vote') onGo('Rankings'); }, [on, i]);

  if (!on) return null;
  const skip = <button type="button" onClick={end} className="h-10 px-1 text-sm font-bold underline">Skip tour</button>;

  if (step.kind === 'ask') {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4">
        <div role="dialog" aria-label="Site tour" className="w-full max-w-md animate-fade-in border-2 border-white bg-[#000] p-6 text-center text-[#fff]">
          <div className="text-5xl" aria-hidden="true">🏏</div>
          <h2 className="font-bebas mt-2 text-4xl uppercase leading-tight">{step.title}</h2>
          <p className="mt-2 text-base">{step.body}</p>
          <div className="mt-5 flex gap-2">
            <button type="button" onClick={end} className="h-11 flex-1 border-2 border-white font-extrabold hover:bg-white/10">No thanks</button>
            <button type="button" onClick={next} className="h-11 flex-1 border-2 border-white bg-neon font-extrabold text-black hover:brightness-110">Let’s go</button>
          </div>
        </div>
      </div>
    );
  }

  if (step.kind === 'bid' || step.kind === 'vote') {
    return (
      <>
        <div className="fixed inset-0 z-[80] bg-black/60" onClick={next} />
        <Card place="top"><Dots i={i} />{step.kind === 'bid' ? <BidGame onDone={next} /> : <VoteGame onDone={next} />}<div className="mt-3">{skip}</div></Card>
      </>
    );
  }

  if (step.kind === 'end') {
    return (
      <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/75 p-4">
        <div role="dialog" aria-label="Site tour" className="w-full max-w-md animate-fade-in border-2 border-white bg-[#000] p-6 text-center text-[#fff]">
          <div className="text-5xl" aria-hidden="true">🏆</div>
          <h2 className="font-bebas mt-2 text-4xl uppercase leading-tight">You’re ready!</h2>
          <p className="mt-2 text-base">Build a balanced squad: batters, bowlers, an all-rounder or two, and a keeper. Then come back to Rankings to see where you stand.</p>
          <button type="button" onClick={end} className="mt-5 h-11 w-full border-2 border-white bg-neon font-extrabold text-black">Start playing</button>
        </div>
      </div>
    );
  }

  // 'point': dim everything except the real button, which glows and waits for a tap.
  const high = rect && rect.y > window.innerHeight / 2;
  return (
    <>
      {rect ? (
        <div className="pointer-events-none fixed z-[80] animate-pulse rounded-md border-[3px] border-[#FFD54A]"
          style={{ left: rect.x - 4, top: rect.y - 4, width: rect.w + 8, height: rect.h + 8, boxShadow: '0 0 0 9999px rgba(0,0,0,0.65), 0 0 18px 4px #FFD54A' }} />
      ) : <div className="pointer-events-none fixed inset-0 z-[80] bg-black/60" />}
      <Card place={high ? 'top' : 'bottom'}>
        <Dots i={i} />
        <h2 className="font-bebas text-3xl uppercase leading-tight">{step.title}</h2>
        <p className="mt-1 text-base leading-snug">{step.body}</p>
        <div className="mt-3 flex items-center gap-2">
          {skip}
          <button type="button" onClick={() => { if (step.tab) onGo(step.tab); next(); }} className="ml-auto h-10 border-2 border-white px-3 text-sm font-extrabold hover:bg-white/10">Take me there</button>
        </div>
      </Card>
    </>
  );
}
