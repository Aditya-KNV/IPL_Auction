import React, { useState } from 'react';
import RankingPage from './RankingPage';
import ManualRankingPage from './ManualRankingPage';

const VIEWS = [
  ['manual', 'Manual', 'You pick your 11 and subs'],
  ['machine', 'Machine', 'The app picks and scores the best teams'],
];

export default function RankingsTab() {
  const [view, setView] = useState('manual');

  return (
    <div>
      <div className="mx-auto flex max-w-md gap-1 p-3 pb-0">
        {VIEWS.map(([key, label, hint]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => setView(key)}
            className={`flex-1 rounded-xl border px-3 py-2 text-left transition ${
              view === key ? 'border-neon/60 bg-neon/[0.08]' : 'border-white/[0.08] bg-surface'
            }`}>
            <span className={`block text-sm font-black ${view === key ? 'text-neon' : 'text-white'}`}>{label}</span>
            <span className="block text-[10px] text-white/35">{hint}</span>
          </button>
        ))}
      </div>
      {view === 'manual'
        ? <div className="mx-auto max-w-7xl p-3 md:p-4"><ManualRankingPage /></div>
        : <RankingPage />}
    </div>
  );
}
