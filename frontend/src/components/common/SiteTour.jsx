import React, { useState } from 'react';
import { RANKING_SYSTEMS } from '../../utils/rankingSystems';

// A short tour for people who have just signed up. It asks first; "No thanks" (or
// Skip, or Esc) ends it for good. Most of it is about the Rankings tab.
const KEY = 'ipl_tour';
const mark = (userId, value) => { try { localStorage.setItem(KEY, JSON.stringify({ userId: String(userId), value })); } catch { /* ignore */ } };
export const queueTour = (userId) => mark(userId, 'pending');
const wantsTour = (userId) => {
  try { const s = JSON.parse(localStorage.getItem(KEY)); return s?.value === 'pending' && s.userId === String(userId); } catch { return false; }
};

const STEPS = [
  { title: 'Welcome! Want a quick tour?', body: 'It takes about a minute and shows you where everything is, with most of the time spent on Rankings, where the winner is decided.', ask: true },
  { tab: 'Lobby', title: 'Lobby', body: 'Pick your team here and share the room code so friends can join. The host starts the auction.' },
  { tab: 'Auction', title: 'Auction', body: 'Players come up one at a time. Tap Bid to raise the price before the clock runs out. The highest bid when it ends buys the player.' },
  { tab: 'Teams', title: 'Teams and Trades', body: 'Teams shows every squad and purse. Trades lets you swap players, or players plus money, with another owner.' },
  { tab: 'Rankings', title: 'Rankings: how a winner is chosen', body: 'This is the most important tab. Once your squad is built, the teams are ranked here. There are two separate rankings. Choose either one at the top of the page.', focus: true },
  ...RANKING_SYSTEMS.map((r) => ({
    tab: 'Rankings', focus: true,
    title: `${r.name} ranking`,
    body: `${r.short} ${r.who}. ${r.winner}. ${r.extra}.`,
  })),
  { tab: 'Rankings', focus: true, title: 'That is it', body: 'Build a balanced squad (batters, bowlers, an all-rounder or two, and a keeper), then use Rankings at the end to see where you stand. Good luck!', last: true },
];

export default function SiteTour({ userId, onGo }) {
  const [on, setOn] = useState(() => userId != null && wantsTour(userId));
  const [i, setI] = useState(0);

  React.useEffect(() => {
    if (!on) return undefined;
    const key = (e) => { if (e.key === 'Escape') end(); };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  if (!on) return null;
  const step = STEPS[i];
  const end = () => { mark(userId, 'done'); setOn(false); };
  const go = (n) => { setI(n); if (STEPS[n].tab) onGo(STEPS[n].tab); };

  return (
    <div className={`fixed inset-0 z-[80] flex justify-center p-4 ${step.focus ? 'pointer-events-none items-end pb-[76px] md:items-end md:pb-6' : 'items-center bg-black/70'}`}>
      <div role="dialog" aria-label="Site tour" className="pointer-events-auto w-full max-w-md border-2 border-white bg-[#000] p-5 text-[#fff] shadow-[0_12px_40px_rgba(0,0,0,0.9)]">
        {!step.ask && <p className="mb-1 text-xs font-bold uppercase tracking-wider text-[#FFD54A]">Step {i} of {STEPS.length - 1}</p>}
        <h2 className="font-bebas text-3xl uppercase leading-tight">{step.title}</h2>
        <p className="mt-2 text-base leading-snug">{step.body}</p>
        <div className="mt-4 flex items-center gap-2">
          {step.ask ? (
            <>
              <button type="button" onClick={end} className="h-10 flex-1 border-2 border-white font-extrabold hover:bg-white/10">No thanks</button>
              <button type="button" onClick={() => go(1)} className="h-10 flex-1 border-2 border-white bg-neon font-extrabold text-black hover:brightness-110">Show me</button>
            </>
          ) : (
            <>
              <button type="button" onClick={end} className="h-10 px-3 text-sm font-bold underline">Skip tour</button>
              <button type="button" onClick={() => go(i - 1)} disabled={i <= 1} className="ml-auto h-10 border-2 border-white px-3 font-extrabold disabled:opacity-40">Back</button>
              <button type="button" onClick={step.last ? end : () => go(i + 1)} className="h-10 border-2 border-white bg-neon px-4 font-extrabold text-black hover:brightness-110">{step.last ? 'Done' : 'Next'}</button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
