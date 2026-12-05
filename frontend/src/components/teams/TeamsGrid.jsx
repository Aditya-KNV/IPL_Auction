import React, { useEffect, useState } from 'react';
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
  ['Batsman', 'Batters'],
  ['Wicket-Keeper', 'Keepers'],
  ['All-Rounder', 'All-rounders'],
  ['Bowler', 'Bowlers'],
];

const money = (team) => {
  const total = normalizeCroreAmount(team.purse ?? 140);
  const left = normalizeCroreAmount(team.remainingPurse ?? 0);
  return { left, spent: normalizeCroreAmount(total - left), pct: total > 0 ? (left / total) * 100 : 0 };
};

function TeamTile({ team, owner, mine, onOpen }) {
  const { left, pct } = money(team);
  const count = team.players?.length ?? 0;
  return (
    <button type="button" onClick={onOpen} data-testid="team-tile" aria-label={`${team.name} squad`}
      className={`card-lift flex min-w-0 flex-col items-center border-2 text-center ${mine ? '!border-white' : ''}`}>
      <span className="block h-2 w-full" style={{ background: calm(team.color) }} />
      <TeamLogo shortName={team.shortName} className="mt-4 h-20 w-full px-3 sm:h-24" />
      <span className="font-bebas mt-3 text-3xl leading-none text-white">{team.shortName}</span>
      <span className="mt-1 w-full truncate px-2 text-xs text-white/50">
        {mine ? 'Your team' : owner ?? team.name}
      </span>
      <span className="mt-3 flex w-full justify-between px-3 text-xs">
        <span className="text-white/60">{count} player{count === 1 ? '' : 's'}</span>
        <b className="text-white">₹{formatCroreAmount(left)} Cr</b>
      </span>
      <span className="mx-3 mb-3 mt-1.5 block h-1.5 self-stretch bg-white/[0.08]">
        <span className="block h-full" style={{ width: `${pct}%`, background: calm(team.color) }} />
      </span>
    </button>
  );
}

// The window for one team: who they bought, grouped by role.
function SquadWindow({ team, owner, mine, onPlayer, loadingId, onClose, covered }) {
  const players = team.players ?? [];
  const { left, spent } = money(team);
  const overseas = players.filter(isOverseasPlayer).length;
  const ink = textOn(calm(team.color));

  useEffect(() => {
    // Escape closes the player window first, so leave this one alone while it is up.
    if (covered) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, covered]);

  return createPortal(
    <div className="fixed inset-0 z-[45] flex items-end justify-center bg-black/70 sm:items-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={`${team.name} squad`} data-testid="squad-window"
        className="flex h-[94dvh] w-full max-w-[1400px] flex-col border-2 border-white bg-obsidian"
        onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b-2 border-white px-4 py-3"
          style={{ background: calm(team.color), color: ink }}>
          <span className="on-team-colour flex-shrink-0">
            <TeamLogo shortName={team.shortName} className="h-16 w-20 sm:h-24 sm:w-28" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="font-bebas text-4xl uppercase leading-none sm:text-6xl">{team.name}</h2>
            <p className="mt-1 truncate text-base font-semibold">{mine ? 'Your team' : owner ?? ''}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"
            className="h-12 w-12 flex-shrink-0 border-2 text-2xl font-bold" style={{ borderColor: ink }}>
            ✕
          </button>
        </div>

        <dl className="grid grid-cols-4 border-b-2 border-white bg-surface text-center">
          {[
            ['Players', players.length],
            ['Overseas', overseas],
            ['Spent (Cr)', formatCroreAmount(spent)],
            ['Left (Cr)', formatCroreAmount(left)],
          ].map(([label, value]) => (
            <div key={label} className="border-r border-white/[0.14] px-1 py-2 last:border-r-0">
              <dd className="font-bebas text-4xl leading-none text-white sm:text-5xl">{value}</dd>
              <dt className="mt-1 text-sm font-semibold text-white/60 sm:text-base">{label}</dt>
            </div>
          ))}
        </dl>

        <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
          {!players.length && <p className="py-8 text-center text-lg text-white/60">No players bought yet</p>}
          <div className="gap-8 sm:columns-2 xl:columns-4">
            {ROLES.map(([role, heading]) => {
              const group = players.filter((p) => p.role === role);
              if (!group.length) return null;
              return (
                <section key={role} className="mb-4 break-inside-avoid">
                  <h3 className="section-title !text-3xl flex justify-between border-b-2 border-white pb-1">
                    <span>{heading}</span><span>{group.length}</span>
                  </h3>
                  <ul>
                    {group.map((p) => (
                      <li key={p._id} className="border-b border-white/[0.1]">
                        <button type="button" onClick={() => onPlayer(p._id)} disabled={!!loadingId}
                          className="flex w-full items-center justify-between gap-3 py-3 text-left hover:bg-white/[0.05] disabled:opacity-50">
                          <span className="min-w-0 text-lg font-semibold leading-snug text-white">
                            {p.name}
                            {isOverseasPlayer(p) && <span className="ml-1 text-xs text-sky-400" title="Overseas">✈</span>}
                            {p.tradedFrom && (
                              <span data-testid="traded-tag" title={`Traded from ${p.tradedFrom.name}`}
                                className="ml-1.5 whitespace-nowrap border border-white/40 px-1 text-xs font-bold text-gold-bright">
                                {p.tradedFrom.shortName} → {team.shortName}
                              </span>
                            )}
                          </span>
                          {p.soldPrice != null && (
                            <span className="flex-shrink-0 text-base font-bold tabular-nums text-white">
                              {formatCroreAmount(p.soldPrice)} Cr
                            </span>
                          )}
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// One logo tile per team in the auction; clicking a tile opens its squad.
export default function TeamsGrid({ teams, myTeamId, teamAssignments = {} }) {
  const { room } = useRoom();
  const [openId, setOpenId] = useState(null);
  const [player, setPlayer] = useState(null);
  const [loadingId, setLoadingId] = useState(null);

  const owners = Object.fromEntries(
    Object.values(teamAssignments).map((a) => [String(a.teamId), a.claimedBy]),
  );
  const isMine = (team) => String(team._id) === String(myTeamId);
  // My team first, the rest in their usual order so tiles do not jump around.
  const taking = [...participatingTeams(teams, teamAssignments)].sort((a, b) => isMine(b) - isMine(a));
  // Looked up by id each time, so an open window follows sales and trades.
  const open = taking.find((t) => String(t._id) === openId);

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
    return <p className="py-10 text-center text-sm text-white/50">No teams picked yet</p>;
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {taking.map((team) => (
          <TeamTile key={team._id} team={team} owner={owners[String(team._id)]} mine={isMine(team)}
            onOpen={() => setOpenId(String(team._id))} />
        ))}
      </div>
      {open && (
        <SquadWindow team={open} owner={owners[String(open._id)]} mine={isMine(open)}
          onPlayer={openPlayer} loadingId={loadingId} covered={!!player}
          onClose={() => setOpenId(null)} />
      )}
      {player && createPortal(<PlayerStatsModal player={player} onClose={() => setPlayer(null)} />, document.body)}
    </>
  );
}
