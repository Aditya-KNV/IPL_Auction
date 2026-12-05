import React, { useState } from 'react';
import { isOverseasPlayer } from '../../utils/playerDisplay';

const ROLE_COLOR = { Batsman: '#3b82f6', Bowler: '#ef4444', 'All-Rounder': '#a855f7', 'Wicket-Keeper': '#f59e0b' };

const Names = ({ players, highlight, numbered }) => (
  <ol>
    {players.map((player, index) => (
      <li key={player._id} className="flex items-center gap-1 text-[11px] leading-[17px]">
        {numbered && <span className="w-3.5 flex-shrink-0 text-right text-[9px] tabular-nums text-white/30">{index + 1}</span>}
        <span className="h-1.5 w-1.5 flex-shrink-0 rounded-full" style={{ background: ROLE_COLOR[player.role] ?? '#6b7280' }} />
        <span className={`truncate ${player._id === highlight ? 'font-bold text-neon' : 'text-white/70'}`} title={`${player.name} · ${player.role}`}>
          {player.name}
        </span>
        {isOverseasPlayer(player) && <span className="flex-shrink-0 text-[9px] text-sky-400" title="Overseas">✈</span>}
      </li>
    ))}
  </ol>
);

const Toggle = ({ open, label, onClick }) => (
  <button type="button" aria-expanded={open} onClick={onClick}
    className={`flex-1 rounded-md border px-1 py-1 text-[10px] font-bold transition ${
      open ? 'border-neon/50 text-neon' : 'border-white/[0.1] text-white/50 hover:text-white'
    }`}>
    {label} {open ? '▴' : '▾'}
  </button>
);

const TeamCard = ({ card, mine }) => {
  const [open, setOpen] = useState(null); // 'subs' | 'bench'
  const { team, starters, subs, bench, note, highlight } = card;
  const toggle = (key) => setOpen((current) => (current === key ? null : key));

  return (
    <div className={`flex min-w-0 flex-col rounded-xl border bg-surface p-2 ${mine ? 'border-neon/50' : 'border-white/[0.07]'}`}>
      <div className="mb-1 flex items-center gap-1.5 border-b border-white/[0.06] pb-1">
        <span className="h-2.5 w-2.5 flex-shrink-0 rounded-full" style={{ background: team.color }} />
        <span className="text-xs font-black text-white">{team.shortName}</span>
        <span className="min-w-0 truncate text-[10px] text-white/35">{team.owner ?? ''}</span>
        {note && <span className="ml-auto flex-shrink-0 text-[11px] font-black tabular-nums text-gold-bright">{note}</span>}
      </div>

      {starters.length
        ? <Names players={starters} highlight={highlight} numbered />
        : <p className="py-3 text-center text-[11px] text-white/25">No line-up yet</p>}

      <div className="mt-auto flex gap-1 pt-1.5">
        {subs && <Toggle open={open === 'subs'} label={`Subs ${subs.length}`} onClick={() => toggle('subs')} />}
        <Toggle open={open === 'bench'} label={`Bench ${bench.length}`} onClick={() => toggle('bench')} />
      </div>
      {open && (
        <div className="mt-1.5 rounded-lg bg-white/[0.04] p-1.5">
          {(open === 'subs' ? subs : bench).length
            ? <Names players={open === 'subs' ? subs : bench} highlight={highlight} />
            : <p className="text-[11px] text-white/25">None</p>}
        </div>
      )}
    </div>
  );
};

// Every team's starters side by side. cards: [{ team: { _id, shortName, color,
// owner }, starters, subs (or null), bench, note, highlight (player id) }]
export default function LineupGrid({ cards, myTeamId }) {
  return (
    <div className="grid grid-cols-2 items-start gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map((card) => (
        <TeamCard key={card.team._id} card={card} mine={String(card.team._id) === String(myTeamId)} />
      ))}
    </div>
  );
}
