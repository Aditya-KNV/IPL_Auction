import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { useRoom } from '../../context/RoomContext';
import api from '../../services/api';
import PlayerStatsModal from '../players/PlayerStatsModal';
import { TeamLogo } from '../common/Logos';
import { formatCroreAmount, normalizeCroreAmount } from '../../utils/currency';
import { participatingTeams } from '../../utils/participatingTeams';
import { isOverseasPlayer } from '../../utils/playerDisplay';
import { textOn, calm } from '../../utils/teamColors';

const ROLES = [
  ['Wicket-Keeper', 'Keepers', 'WK'],
  ['Batsman', 'Batters', 'BAT'],
  ['All-Rounder', 'All-rounders', 'AR'],
  ['Bowler', 'Bowlers', 'BWL'],
];

const money = (team) => {
  const total = normalizeCroreAmount(team.purse ?? 140);
  const left = normalizeCroreAmount(team.remainingPurse ?? 0);
  return { left, spent: normalizeCroreAmount(total - left) };
};

// One team, with its whole squad shown, as compact as it can be: the page fits
// every team on one screen, so names run in two columns and prices sit in a tooltip.
function TeamSquad({ team, owner, mine, onPlayer, loadingId }) {
  const players = team.players ?? [];
  const { left, spent } = money(team);
  const overseas = players.filter(isOverseasPlayer).length;
  const colour = calm(team.color);
  const ink = textOn(colour);
  const ordered = ROLES.flatMap(([role]) => players.filter((p) => p.role === role));
  const counts = ROLES.map(([role, , short]) => [short, players.filter((p) => p.role === role).length]);

  return (
    <article data-testid="team-squad" aria-label={`${team.name} squad`}
      className={`flex min-h-0 min-w-0 flex-col overflow-hidden border-2 bg-surface ${mine ? 'border-white' : 'border-white/[0.4]'}`}>
      <header className="flex flex-shrink-0 items-center gap-2 border-b-2 border-white px-2.5 py-1.5" style={{ background: colour, color: ink }}>
        <span className="on-team-colour flex-shrink-0">
          <TeamLogo shortName={team.shortName} className="h-9 w-10" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="font-bebas truncate text-2xl uppercase leading-none" title={team.name}>{team.name}</h2>
          <p className="truncate text-xs font-semibold leading-tight">{mine ? 'Your team' : owner ?? ''}</p>
        </div>
      </header>

      <dl className="flex-shrink-0 border-b border-white/[0.3] px-2.5 py-1 text-xs font-semibold text-white/70">
        <div className="flex flex-wrap justify-between gap-x-2">
          <span><b className="text-white">{players.length}</b> players</span>
          <span><b className="text-white">{overseas}</b> ✈</span>
          <span><b className="text-white">{formatCroreAmount(spent)}</b> spent</span>
          <span><b className="text-white">{formatCroreAmount(left)}</b> left</span>
        </div>
        <div className="mt-0.5 flex justify-between text-white/50">
          {counts.map(([short, n]) => <span key={short}>{short} {n}</span>)}
        </div>
      </dl>

      <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto px-2.5 py-1.5" style={{ fontSize: 'clamp(10px, 1.3vh, 14px)' }}>
        {!players.length && <p className="py-3 text-center text-white/60">No players yet</p>}
        <ul className="columns-2 gap-x-3">
          {ordered.map((p) => (
            <li key={p._id} className="break-inside-avoid border-b border-white/[0.12]">
              <button type="button" onClick={() => onPlayer(p._id)} disabled={!!loadingId}
                title={`${p.name} · ${p.role}${p.soldPrice != null ? ` · ${formatCroreAmount(p.soldPrice)} Cr` : ''}`}
                className="block w-full py-0 text-left leading-[1.35] hover:bg-white/[0.05] disabled:opacity-50">
                <span className="block truncate font-semibold text-white">
                  {p.name}
                  {isOverseasPlayer(p) && <span className="ml-0.5 text-sky-400">✈</span>}
                </span>
                {p.tradedFrom && (
                  <span data-testid="traded-tag" title={`Traded from ${p.tradedFrom.name}`}
                    className="block whitespace-nowrap text-[0.75em] font-bold text-gold-bright">
                    {p.tradedFrom.shortName} → {team.shortName}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </article>
  );
}

// Every team in the auction with its squad open: no clicking needed to look.
export default function TeamsGrid({ teams, myTeamId, teamAssignments = {} }) {
  const { room } = useRoom();
  const [player, setPlayer] = useState(null);
  const [loadingId, setLoadingId] = useState(null);

  const owners = Object.fromEntries(
    Object.values(teamAssignments).map((a) => [String(a.teamId), a.claimedBy]),
  );
  const isMine = (team) => String(team._id) === String(myTeamId);
  // My team first, the rest in their usual order so cards do not jump around.
  const taking = [...participatingTeams(teams, teamAssignments)].sort((a, b) => isMine(b) - isMine(a));

  const openPlayer = async (id) => {
    if (loadingId) return;
    setLoadingId(String(id));
    try {
      const { data } = await api.get(`/players/${id}`, { params: room?.code ? { roomCode: room.code } : {} });
      setPlayer(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingId(null);
    }
  };

  if (!taking.length) {
    return <p className="py-10 text-center text-lg text-white/60">No teams picked yet</p>;
  }

  // Two rows once there are more than five teams, so 10 teams are 5 x 2.
  const rows = taking.length > 5 ? 2 : 1;
  const cols = Math.ceil(taking.length / rows);

  return (
    <>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:h-full lg:[grid-template-columns:repeat(var(--cols),minmax(0,1fr))] lg:[grid-template-rows:repeat(var(--rows),minmax(0,1fr))]"
        style={{ '--rows': rows, '--cols': cols }}>
        {taking.map((team) => (
          <TeamSquad key={team._id} team={team} owner={owners[String(team._id)]} mine={isMine(team)}
            onPlayer={openPlayer} loadingId={loadingId} />
        ))}
      </div>
      {player && createPortal(<PlayerStatsModal player={player} onClose={() => setPlayer(null)} />, document.body)}
    </>
  );
}
