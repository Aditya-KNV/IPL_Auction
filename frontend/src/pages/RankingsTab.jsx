import React, { useState } from 'react';
import RankingPage from './RankingPage';
import ManualRankingPage from './ManualRankingPage';
import PageBand from '../components/common/PageBand';
import { RANKING_SYSTEMS } from '../utils/rankingSystems';

export default function RankingsTab() {
  const [view, setView] = useState('manual');

  return (
    <div>
      <PageBand title="Rankings">{RANKING_SYSTEMS.length} ranking systems</PageBand>
      <div className="page-width p-3 md:px-6 md:py-4">
        <p className="mb-2 text-base font-bold text-white">
          There are {RANKING_SYSTEMS.length} separate rankings. Choose one to see it.
        </p>
        <div role="group" aria-label="Ranking type" className="mb-5 grid gap-2 sm:grid-cols-2">
          {RANKING_SYSTEMS.map(({ key, name, short }, i) => (
            <button key={key} data-tour={`rank-${key}`} type="button" aria-pressed={view === key} onClick={() => setView(key)}
              className={`border-2 border-white px-4 py-3 text-left ${view === key ? 'bg-neon text-black' : 'bg-surface text-white hover:bg-white/[0.06]'}`}>
              <span className="font-bebas block text-3xl uppercase leading-tight">{i + 1}. {name} ranking</span>
              <span className="block text-base opacity-80">{short}</span>
            </button>
          ))}
        </div>
        {view === 'manual' ? <ManualRankingPage /> : <RankingPage />}
      </div>
    </div>
  );
}
