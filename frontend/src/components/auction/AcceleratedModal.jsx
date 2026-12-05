import React, { useState, useMemo } from 'react';
import api from '../../services/api';
import { useRoom } from '../../context/RoomContext';
import PageBand, { TABLE_HEAD } from '../common/PageBand';
import { ROLE_STYLE } from '../../utils/playerDisplay';
import { calm } from '../../utils/teamColors';
import PlayerStatsModal from '../players/PlayerStatsModal';
import RatingFilters, { activeRatingFilters, meetsRatingFilters } from '../players/RatingFilters';

const ROLE_ORDER = ['Batsman', 'Wicket-Keeper', 'All-Rounder', 'Bowler'];

const isOverseas = (p) => {
  const nat = String(p?.nationality || '').trim().toLowerCase();
  return nat.length > 0 && nat !== 'indian';
};

/* ── Sub-components ──────────────────────────────────────────────────────── */

const TeamRow = ({ team, teamId, submitted }) => (
  <div className="flex items-center gap-3 border-2 border-white bg-surface px-3 py-2.5"
    style={{ borderLeft: `8px solid ${calm(team?.color) || '#55534e'}` }}>
    <span className="font-bebas flex-1 truncate text-xl uppercase text-white">{team?.name ?? teamId}</span>
    {submitted ? (
      <span className="text-xs font-bold text-neon flex items-center gap-1">
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2.5} d="M5 13l4 4L19 7" />
        </svg>
        Done
      </span>
    ) : (
      <span className="text-xs text-white/30 flex items-center gap-1">
        <svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24">
          <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
          <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
        </svg>
        Selecting…
      </span>
    )}
  </div>
);

/* ── Main component ──────────────────────────────────────────────────────── */

/**
 * props:
 *   players          – available+unsold player list for selection
 *   maxPicks         – max players per team (host-configured)
 *   expectedTeamIds  – team IDs that must submit
 *   submittedTeamIds – team IDs that already submitted
 *   allSubmitted     – boolean
 *   myTeamId         – string | null (null = host with no team)
 *   isHost           – boolean
 *   allTeams         – array from useMyTeam for name/color lookup
 *   onSubmit(picks)  – called with array of selected playerIds (may be empty)
 *   onBegin()        – host only
 *   onCancel()       – host only
 */
export default function AcceleratedModal({
  players         = [],
  maxPicks        = 7,
  expectedTeamIds = [],
  submittedTeamIds = [],
  allSubmitted    = false,
  myTeamId        = null,
  isHost          = false,
  allTeams        = [],
  onSubmit,
  onBegin,
  onCancel,
}) {
  const [selected,    setSelected]    = useState(new Set());
  const [localDone,   setLocalDone]   = useState(false);
  const [search,      setSearch]      = useState('');
  const [roleFilter,  setRoleFilter]  = useState('All');
  const [ratingMins,  setRatingMins]  = useState({});
  const [statsPlayer, setStatsPlayer] = useState(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const { room } = useRoom();

  const teamById = useMemo(() => {
    const m = {};
    for (const t of allTeams) m[String(t._id)] = t;
    return m;
  }, [allTeams]);

  const serverConfirmedMe = myTeamId
    ? submittedTeamIds.map(String).includes(String(myTeamId))
    : false;
  const myDone = localDone || serverConfirmedMe;

  const showSelection = !!myTeamId && !myDone;

  const toggle = (id) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) { next.delete(id); return next; }
      if (maxPicks > 0 && next.size >= maxPicks) return prev;
      next.add(id);
      return next;
    });
  };

  const handleSubmit = () => {
    onSubmit([...selected]);
    setLocalDone(true);
  };

  const openStats = async (e, id) => {
    e.stopPropagation();
    setLoadingStats(true);
    try {
      const { data } = await api.get(`/players/${id}`, { params: room?.code ? { roomCode: room.code } : {} });
      setStatsPlayer(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingStats(false);
    }
  };

  const handleRoleChange = (r) => {
    setRoleFilter(r);
    setRatingMins({});
  };

  const ratingFilters = activeRatingFilters(roleFilter, ratingMins);

  const filteredPlayers = useMemo(() => {
    const active = activeRatingFilters(roleFilter, ratingMins);
    return players.filter((p) => {
      if (roleFilter !== 'All' && p.role !== roleFilter) return false;
      if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
      return meetsRatingFilters(p, active);
    });
  }, [players, roleFilter, search, ratingMins]);

  // Grouped by role, keeping the pool's order within each group.
  const rank = (role) => (ROLE_ORDER.indexOf(role) + 1) || ROLE_ORDER.length + 1;
  const rows = [...filteredPlayers].sort((a, b) => rank(a.role) - rank(b.role));

  const hasFilters = roleFilter !== 'All' || search || ratingFilters.length > 0;

  const full = maxPicks > 0 && selected.size >= maxPicks;
  const clear = () => { handleRoleChange('All'); setSearch(''); };

  const tick = (on) => (
    <span aria-hidden="true"
      className={`flex h-5 w-5 flex-shrink-0 items-center justify-center border-2 border-white ${on ? 'bg-neon text-black' : ''}`}>
      {on && '✓'}
    </span>
  );
  const chip = (role) => (
    <span className="inline-block min-w-[108px] px-2 py-0.5 text-center text-xs font-extrabold" style={ROLE_STYLE[role]}>{role}</span>
  );
  const info = (p) => (
    <button type="button" onClick={(e) => openStats(e, String(p._id))} aria-label={`Stats for ${p.name}`}
      className="h-8 flex-shrink-0 border-2 border-white px-2 text-xs font-extrabold text-white">
      Stats
    </button>
  );

  return (
    <>
      <div role="dialog" aria-modal="true" aria-label="Accelerated auction" data-testid="accelerated"
        className="fixed inset-0 z-50 flex flex-col bg-obsidian">
        <PageBand title="Accelerated auction">
          {showSelection
            ? maxPicks === 0
              ? 'No picks allowed. Submit to confirm.'
              : `${selected.size} of ${maxPicks} picked`
            : `${submittedTeamIds.length} of ${expectedTeamIds.length} teams submitted`}
          {isHost && (
            <button type="button" onClick={onCancel} className="ml-4 border-2 border-current px-3 py-1 text-sm">Cancel</button>
          )}
        </PageBand>

        {showSelection ? (
          <>
            <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto"><div className="page-width p-3 md:px-6 md:py-4">
              <div className="mb-3 flex flex-wrap items-stretch gap-2">
                <input type="text" placeholder="Search name" aria-label="Search name" value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className="min-h-[44px] flex-[1_1_200px] border-2 border-white bg-surface px-3 text-sm text-white placeholder-white/40" />
                <div role="group" aria-label="Role" className="flex flex-wrap gap-2">
                  {['All', ...ROLE_ORDER].map((r) => (
                    <button key={r} type="button" onClick={() => handleRoleChange(r)} aria-pressed={roleFilter === r}
                      className={`h-11 border-2 border-white px-3.5 text-sm font-extrabold ${roleFilter === r && r === 'All' ? 'bg-neon text-black' : 'bg-surface text-white'}`}
                      style={roleFilter === r && r !== 'All' ? ROLE_STYLE[r] : undefined}>
                      {r}
                    </button>
                  ))}
                </div>
                {hasFilters && <button type="button" onClick={clear} className="btn-ink px-3 text-xs">Clear filters</button>}
              </div>
              <div className="mb-3">
                <RatingFilters role={roleFilter} mins={ratingMins} onChange={setRatingMins} />
              </div>

              {/* Phone list */}
              <ul className="panel divide-y divide-white/[0.1] md:hidden">
                {rows.map((p) => {
                  const id = String(p._id);
                  const on = selected.has(id);
                  return (
                    <li key={id} className="flex items-center gap-2 pr-2" style={{ borderLeft: `8px solid ${ROLE_STYLE[p.role]?.background}` }}>
                      <button type="button" aria-pressed={on} disabled={!on && full} onClick={() => toggle(id)}
                        className="flex min-w-0 flex-1 items-center gap-3 px-2 py-2.5 text-left disabled:opacity-40">
                        {tick(on)}
                        <span className="min-w-0">
                          <span className="font-bebas block truncate text-xl uppercase leading-tight text-white">
                            {p.name}{isOverseas(p) && <span className="ml-1 text-xs">✈</span>}
                          </span>
                          <span className="block truncate text-xs text-white/60">
                            {p.role} · ₹{p.basePrice} Cr{p.status === 'unsold' ? ' · Unsold' : ''}
                            {ratingFilters.map((f) => ` · ${f.label} ${f.value(p)}`).join('')}
                          </span>
                        </span>
                      </button>
                      {info(p)}
                    </li>
                  );
                })}
              </ul>

              <div className="panel hidden overflow-x-auto md:block">
                <table className="w-full text-sm tabular-nums">
                  <thead>
                    <tr className="text-left text-xs" style={TABLE_HEAD}>
                      <th className="px-4 py-2.5">Player</th>
                      <th className="px-4 py-2.5">Role</th>
                      <th className="px-4 py-2.5">Nationality</th>
                      <th className="px-4 py-2.5 text-right">Base (Cr)</th>
                      {ratingFilters.map((f) => <th key={f.key} className="whitespace-nowrap px-4 py-2.5 text-right">{f.label}</th>)}
                      <th className="px-4 py-2.5">Status</th>
                      <th className="px-4 py-2.5"><span className="sr-only">Stats</span></th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((p) => {
                      const id = String(p._id);
                      const on = selected.has(id);
                      const blocked = !on && full;
                      return (
                        <tr key={id} onClick={() => !blocked && toggle(id)}
                          className={`border-b border-white/[0.16] ${on ? 'bg-neon/[0.12]' : 'hover:bg-white/[0.06]'} ${blocked ? 'opacity-40' : 'cursor-pointer'}`}>
                          <td className="px-4 py-1.5" style={{ borderLeft: `8px solid ${ROLE_STYLE[p.role]?.background}` }}>
                            <button type="button" aria-pressed={on} disabled={blocked}
                              onClick={(e) => { e.stopPropagation(); toggle(id); }}
                              className="flex items-center gap-3 text-left">
                              {tick(on)}
                              <span className="font-bebas text-[22px] uppercase leading-tight text-white">{p.name}</span>
                              {isOverseas(p) && <span className="text-xs text-white">✈</span>}
                            </button>
                          </td>
                          <td className="px-4 py-1.5">{chip(p.role)}</td>
                          <td className="px-4 py-1.5 text-white">{p.nationality}</td>
                          <td className="px-4 py-1.5 text-right font-black text-white">₹{p.basePrice}</td>
                          {ratingFilters.map((f) => <td key={f.key} className="px-4 py-1.5 text-right font-semibold text-white">{f.value(p)}/10</td>)}
                          <td className="px-4 py-1.5 font-semibold capitalize text-white/60">{p.status}</td>
                          <td className="px-4 py-1.5 text-right">{info(p)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {rows.length === 0 && <p className="py-8 text-center text-sm text-white/50">No players found</p>}
            </div></div>

            <div className="page-width flex flex-shrink-0 flex-wrap items-center justify-between gap-3 border-t-2 border-white px-3 py-3 md:px-6">
              <p aria-live="polite" className="text-sm font-bold text-white">{rows.length} players · {selected.size} picked</p>
              <button type="button" onClick={handleSubmit}
                className="h-11 flex-1 border-2 border-white bg-neon px-6 text-sm font-extrabold text-black md:flex-none">
                {selected.size === 0 ? 'Submit with no picks' : `Confirm ${selected.size} player${selected.size !== 1 ? 's' : ''}`}
              </button>
            </div>
          </>
        ) : (
          <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto"><div className="page-width p-3 md:px-6 md:py-4">
            {myDone && !isHost && !allSubmitted && (
              <p className="pb-4 text-sm text-white/60">Your picks are in. Waiting for other teams…</p>
            )}
            <div className="grid gap-2 md:grid-cols-2 lg:grid-cols-3">
              {expectedTeamIds.map((tid) => (
                <TeamRow key={tid} teamId={tid} team={teamById[tid]}
                  submitted={submittedTeamIds.map(String).includes(String(tid))} />
              ))}
            </div>
            {expectedTeamIds.length === 0 && (
              <p className="py-6 text-center text-sm text-white/50">No teams are assigned to this room yet.</p>
            )}
            {isHost && (
              <div className="mt-5 max-w-md">
                {!allSubmitted && <p className="mb-2 text-sm text-white/60">You can begin now or wait for all teams to submit.</p>}
                <button type="button" onClick={onBegin}
                  className={`h-12 w-full border-2 border-white text-sm font-extrabold ${allSubmitted ? 'bg-neon text-black' : 'bg-surface text-white'}`}>
                  {allSubmitted ? 'Begin accelerated auction' : `Begin now (${submittedTeamIds.length}/${expectedTeamIds.length} submitted)`}
                </button>
              </div>
            )}
          </div></div>
        )}
      </div>

      {/* Stats modal — rendered after the main modal so it stacks on top */}
      {statsPlayer && (
        <PlayerStatsModal player={statsPlayer} onClose={() => setStatsPlayer(null)} />
      )}
      {loadingStats && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 pointer-events-none">
          <svg className="h-8 w-8 animate-spin text-neon" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
        </div>
      )}
    </>
  );
}
