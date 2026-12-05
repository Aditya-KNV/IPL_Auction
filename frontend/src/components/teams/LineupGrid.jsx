import React, { useState } from 'react';
import { isOverseasPlayer, ROLE_STYLE } from '../../utils/playerDisplay';
import { TeamLogo } from '../common/Logos';

const ROLE_SHORT = { Batsman: 'BAT', Bowler: 'BWL', 'All-Rounder': 'AR', 'Wicket-Keeper': 'WK' };
const Names = ({ players, highlight, numbered }) => (
  <ol>
    {players.map((player, index) => (
      <li key={player._id} className="flex items-center gap-2 border-b border-white/[0.08] py-1.5 text-lg leading-tight last:border-b-0">
        {numbered && <span className="w-6 flex-shrink-0 text-right text-base font-bold tabular-nums text-white/60">{index + 1}</span>}
        <span className={`min-w-0 flex-1 break-words ${player._id === highlight ? 'font-extrabold text-neon' : 'font-semibold text-white'}`} title={`${player.name} · ${player.role}`}>
          {player.name}
          {isOverseasPlayer(player) && <span className="ml-1 text-sm text-sky-400" title="Overseas">✈</span>}
        </span>
        <span className="w-11 flex-shrink-0 py-0.5 text-center text-[13px] font-extrabold" style={ROLE_STYLE[player.role]}>
          {ROLE_SHORT[player.role]}
        </span>
      </li>
    ))}
  </ol>
);

const Toggle = ({ open, label, onClick }) => (
  <button type="button" aria-expanded={open} onClick={onClick}
    className={`flex-1 border-2 px-1 py-1.5 text-base font-bold transition ${
      open ? 'border-white bg-neon text-black' : 'border-white/[0.3] text-white/70 hover:text-white'
    }`}>
    {label} {open ? '▴' : '▾'}
  </button>
);

const TeamCard = ({ card, mine }) => {
  const [open, setOpen] = useState(null); // 'subs' | 'bench'
  const { team, starters, subs, bench, note, highlight } = card;
  const toggle = (key) => setOpen((current) => (current === key ? null : key));

  return (
    <div className={`flex min-w-0 flex-col border-2 bg-surface p-3 ${mine ? 'border-white' : 'border-white/[0.14]'}`}>
      <div className="mb-1 flex items-center gap-2 border-b-2 border-white pb-2">
        <TeamLogo shortName={team.shortName} className="h-10 w-10" />
        <span className="font-bebas text-3xl leading-none text-white">{team.shortName}</span>
        <span className="min-w-0 truncate text-sm text-white/60">{team.owner ?? ''}</span>
        {note && <span className="ml-auto flex-shrink-0 text-lg font-black tabular-nums text-gold-bright">{note}</span>}
      </div>

      {starters.length
        ? <Names players={starters} highlight={highlight} numbered />
        : <p className="py-3 text-center text-base text-white/60">No line-up yet</p>}

      <div className="mt-auto flex gap-2 pt-2">
        {subs && <Toggle open={open === 'subs'} label={`Subs ${subs.length}`} onClick={() => toggle('subs')} />}
        <Toggle open={open === 'bench'} label={`Bench ${bench.length}`} onClick={() => toggle('bench')} />
      </div>
      {open && (
        <div className="mt-2 bg-white/[0.04] px-2">
          {(open === 'subs' ? subs : bench).length
            ? <Names players={open === 'subs' ? subs : bench} highlight={highlight} />
            : <p className="py-2 text-base text-white/60">None</p>}
        </div>
      )}
    </div>
  );
};

// Every team's starters side by side. cards: [{ team: { _id, shortName, color,
// owner }, starters, subs (or null), bench, note, highlight (player id) }]
export default function LineupGrid({ cards, myTeamId }) {
  return (
    <div className="grid grid-cols-1 items-start gap-3 sm:grid-cols-2 lg:grid-cols-3 min-[2200px]:grid-cols-5">
      {cards.map((card) => (
        <TeamCard key={card.team._id} card={card} mine={String(card.team._id) === String(myTeamId)} />
      ))}
    </div>
  );
}
