import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRoom } from '../context/RoomContext';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import { useResume } from '../hooks/useResume';
import api from '../services/api';
import ConfirmDialog from '../components/common/ConfirmDialog';
import LineupGrid from '../components/teams/LineupGrid';
import LineupEditor from '../components/teams/LineupEditor';
import RankingList from '../components/teams/RankingList';
import { TeamCard, ScoreTable } from './RankingPage';
import { TABLE_HEAD } from '../components/common/PageBand';
import { calm } from '../utils/teamColors';
const ROLE_ORDER = ['Wicket-Keeper', 'Batsman', 'All-Rounder', 'Bowler'];

const EMPTY = {
  ready: false, auctionEnded: false, locked: false, teams: [], myTeamId: null, lineups: {},
  scores: null, myVote: null, voted: [], expected: [], result: null,
};
// Events after which something shown here may have changed.
const EVENTS = ['ranking:manual-updated', 'auction:completed', 'auction:status', 'trade:updated', 'room:teams-updated', 'connect'];

const byRole = (a, b) => (ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)) || a.name.localeCompare(b.name);

const Notice = ({ children }) => (
  <div className="panel p-6 text-lg text-white/70">{children}</div>
);
const Action = ({ primary, className = '', ...props }) => (
  <button type="button"
    className={`rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
      primary ? 'bg-neon text-black hover:brightness-110' : 'border-2 border-white text-white hover:bg-white/[0.06]'
    } ${className}`}
    {...props} />
);

// The machine's full breakdown of every hand-picked line-up, as in machine ranking.
function MachineScores({ scores }) {
  const [mode, setMode] = useState('playing12');
  const rows = scores[mode];

  return (
    <div className="space-y-3">
      <div className="seg max-w-md">
        {[['playing12', 'Playing 12'], ['squad', 'Squad (with bench)']].map(([key, label]) => (
          <button key={key} type="button" aria-pressed={mode === key} onClick={() => setMode(key)}
            className={`flex-1 rounded-lg px-3 py-2 text-xs font-bold transition ${
              mode === key ? 'bg-neon text-black' : 'text-white/40 hover:text-white'
            }`}>
            {label}
          </button>
        ))}
      </div>
      {rows.some((row) => !row.breakdown)
        ? <Notice>These scores were saved without a breakdown. The host can press “Score again”.</Notice>
        : <ScoreTable>{rows.map((row) => {
          const entry = {
            rank: row.position,
            teamName: row.name,
            teamShortName: row.shortName,
            note: row.impactSub ? `Impact sub: ${row.impactSub.name} · bats ${row.impactSub.position}` : 'No impact sub',
            ...(mode === 'squad'
              ? { squadScore: row.score, squadBreakdown: row.breakdown, squadPlaying12: row.players }
              : { score: row.score, breakdown: row.breakdown, playing12: row.players }),
          };
          return <TeamCard key={`${row.teamId}-${mode}`} entry={entry} mode={mode} />;
        })}</ScoreTable>}
    </div>
  );
}

// Owners build their own teams, see everyone's, vote, and can have the machine
// score the hand-picked line-ups.
export default function ManualRankingPage() {
  const { room } = useRoom();
  const { user } = useAuth();
  const { socket } = useSocket();
  const [data, setData] = useState(EMPTY);
  const [order, setOrder] = useState(null); // my unsaved ranking
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null); // { title, message, label, run }
  const [chosen, setChosen] = useState(null); // the view picked; null follows the stage
  const latest = useRef(0);

  const amHost = user?.id != null && room?.hostUserId === String(user.id);

  const refresh = useCallback(async () => {
    if (!room?.code) return;
    latest.current += 1;
    const request = latest.current;
    try {
      const res = await api.get('/ranking/manual', { params: { roomCode: room.code } });
      if (request === latest.current) setData(res.data);
    } catch (err) {
      if (request === latest.current) setError(err.response?.data?.message ?? 'Could not load the line-ups.');
    }
  }, [room?.code]);

  useEffect(() => { refresh(); }, [refresh]);
  useResume(refresh);
  useEffect(() => {
    if (!socket) return undefined;
    EVENTS.forEach((event) => socket.on(event, refresh));
    return () => EVENTS.forEach((event) => socket.off(event, refresh));
  }, [socket, refresh]);

  const call = async (path, body) => {
    setBusy(true);
    setError('');
    try {
      await api.post(`/ranking/manual/${path}`, { roomCode: room.code, ...body });
      return true;
    } catch (err) {
      setError(err.response?.data?.message ?? 'Something went wrong. Please try again.');
      return false;
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const { teams, myTeamId, lineups, locked, result, scores } = data;
  const byId = Object.fromEntries(teams.map((t) => [t._id, t]));
  const mine = byId[myTeamId];
  const saved = lineups[myTeamId];

  const cards = teams.map((team) => {
    const lineup = lineups[team._id];
    const players = Object.fromEntries(team.players.map((p) => [p._id, p]));
    const list = (ids) => (ids ?? []).map((id) => players[id]).filter(Boolean); // saved order
    const used = new Set([...(lineup?.xi ?? []), ...(lineup?.subs ?? [])]);
    const row = scores?.playing12.find((r) => r.teamId === team._id);
    const picked = list(lineup?.subs);
    return {
      team,
      starters: list(lineup?.xi), // in batting order
      subs: [...picked].sort(byRole),
      bench: team.players.filter((p) => !used.has(p._id)).sort(byRole),
      note: row ? row.score : null,
      highlight: row?.impactSub?._id,
    };
  });

  // Owner voting: all teams but my own, best first.
  const others = teams.filter((t) => t._id !== myTeamId).map((t) => t._id);
  const current = (order ?? data.myVote ?? others).filter((id) => byId[id] && id !== myTeamId);
  const ranking = [...current, ...others.filter((id) => !current.includes(id))];
  const waiting = data.expected.filter((id) => !data.voted.includes(id));
  const savedCount = Object.keys(lineups).length;
  const submitted = data.expected.filter((id) => lineups[id]);
  const missing = data.expected.filter((id) => !lineups[id]);
  const names = (ids) => ids.map((id) => byId[id]?.shortName ?? '?').join(', ');

  if (!data.ready) {
    return (
      <Notice>
        {data.auctionEnded
          ? 'Line-ups open when the host closes trading in the Trades tab.'
          : 'Line-ups open when the auction has ended and the host has closed trading.'}
      </Notice>
    );
  }

  const views = [
    ['mine', 'Your line-up', locked ? 'Locked' : saved ? 'Saved' : 'Not saved yet'],
    ['teams', 'All teams', `${savedCount} line-up${savedCount === 1 ? '' : 's'} saved`],
    ['ranking', 'Owners’ ranking', result ? 'Results are out' : locked ? 'Voting is open' : 'Opens after lock'],
    ...(scores ? [['scores', 'Machine scores', 'Line-ups rated']] : []),
  ];
  // Until a view is picked, show whatever needs doing now.
  const stage = locked ? 'ranking' : mine ? 'mine' : 'teams';
  const view = views.some(([key]) => key === chosen) ? chosen : stage;

  const askLock = () => setConfirm(locked
    ? { title: 'Unlock line-ups?', message: 'Owners can change line-ups again. Rankings already submitted and machine scores are cleared.', label: 'Unlock', run: () => call('lock', { locked: false }) }
    : { title: 'Lock line-ups?', message: `${missing.length ? `${names(missing)} ${missing.length === 1 ? 'has' : 'have'} not submitted a line-up yet. ` : ''}Nobody can change a line-up after this unless you unlock them. Voting then opens.`, label: 'Lock', run: () => call('lock', { locked: true }) });
  const score = async () => { if (await call('score', {})) setChosen('scores'); };

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="border-2 border-[#fff] bg-[#C4220F] p-3 text-base font-bold text-[#fff]">{error}</div>
      )}

      <div role="group" aria-label="Manual ranking view"
        className={`grid grid-cols-2 gap-2 ${views.length === 4 ? 'md:grid-cols-4' : 'md:grid-cols-3'}`}>
        {views.map(([key, label, status]) => (
          <button key={key} type="button" aria-pressed={view === key} onClick={() => setChosen(key)}
            className={`min-w-0 border-2 border-white px-3 py-2.5 text-left ${view === key ? 'bg-neon text-black' : 'bg-surface text-white hover:bg-white/[0.06]'}`}>
            <span className="font-bebas block text-2xl uppercase leading-tight">{label}</span>
            <span className="block text-sm opacity-80">{status}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-b-2 border-white pb-4">
        <p role="status" className="text-base text-white/80">
          <b className={missing.length ? 'text-gold-bright' : 'text-neon'}>{submitted.length} of {data.expected.length}</b>
          {' '}players have submitted their line-up
          {missing.length > 0 && ` · waiting for ${names(missing)}`}
          {locked ? ' · locked' : data.expected.length > 0 && ' · saving closes once everyone has saved'}
        </p>
        {amHost && (
          <div className="flex flex-wrap gap-2">
            {locked && (
              <Action primary disabled={busy} onClick={score}>
                {scores ? 'Score again' : 'Machine score these line-ups'}
              </Action>
            )}
            {!(result && locked) && (
              <Action disabled={busy || (!locked && !savedCount)} onClick={askLock}>
                {locked ? 'Unlock line-ups' : 'Lock line-ups'}
              </Action>
            )}
          </div>
        )}
      </div>

      {/* The editor stays mounted so an unsaved line-up survives a look elsewhere. */}
      {!locked && (
        <section hidden={view !== 'mine'}>
          {mine?.players.length
            ? <LineupEditor key={`${myTeamId}:${mine.players.length}`} squad={mine.players} saved={saved} busy={busy}
                onSave={(lineup) => call('lineup', lineup)} Action={Action} />
            : <Notice>{mine ? 'Your squad is empty.' : 'Pick a team in the Lobby tab to build a line-up.'}</Notice>}
        </section>
      )}
      {locked && view === 'mine' && (mine
        ? <LineupGrid cards={cards.filter((card) => card.team._id === myTeamId)} myTeamId={myTeamId} />
        : <Notice>Pick a team in the Lobby tab to build a line-up.</Notice>)}

      {view === 'teams' && <LineupGrid cards={cards} myTeamId={myTeamId} />}

      {view === 'scores' && <MachineScores scores={scores} />}

      {view === 'ranking' && (
        <section className="mx-auto max-w-3xl">
        {result ? (
          <div className="overflow-x-auto panel">
            <table className="w-full text-lg">
              <thead>
                <tr className="text-left text-xs" style={TABLE_HEAD}>
                  <th className="px-4 py-2.5">#</th>
                  <th className="px-4 py-2.5">Team</th>
                  <th className="px-4 py-2.5 text-right">Average place</th>
                  <th className="px-4 py-2.5 text-right">1st places</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.teamId} className={`border-b border-white/[0.04] ${row.teamId === myTeamId ? 'bg-neon/[0.06]' : ''}`}>
                    <td className="px-4 py-2 font-black text-white" style={{ borderLeft: `8px solid ${calm(row.color)}` }}>{row.position}</td>
                    <td className="px-3 py-2">
                      <span className="font-bebas text-[22px] uppercase leading-tight text-white">{row.name}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-white/70">
                      {row.average ?? '—'}<span className="text-white/25"> ({row.votes})</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-white/70">{row.firstPlaces}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-3 py-2 text-[13px] text-white/30">
              From {result.voters} ranking{result.voters === 1 ? '' : 's'}; in brackets, how many owners ranked the team.
            </p>
          </div>
        ) : !locked ? (
          <Notice>Voting opens when the host locks the line-ups.</Notice>
        ) : (
          <div className="space-y-2">
            {myTeamId ? (
              <>
                <p className="text-base text-white/70">Rank every other team, best first. Drag ⠿ or use ▲ ▼.</p>
                <RankingList ranking={ranking} teams={byId} onChange={setOrder} />
                <Action primary className="w-full" disabled={busy}
                  onClick={async () => { if (await call('vote', { order: ranking })) setOrder(null); }}>
                  {!data.myVote ? 'Submit ranking' : order ? 'Update ranking' : 'Ranking saved — change it above to update'}
                </Action>
              </>
            ) : (
              <Notice>Pick a team in the Lobby tab to take part.</Notice>
            )}
            <p className="text-base text-white/70">
              {data.voted.length} of {data.expected.length} owners have ranked
              {waiting.length > 0 && ` · waiting for ${names(waiting)}`}
            </p>
            {amHost && (
              <Action className="w-full" disabled={busy || !data.voted.length}
                onClick={() => (waiting.length
                  ? setConfirm({ title: 'Reveal without everyone?', message: `${waiting.length} owner(s) have not ranked yet. Their ranking will not count.`, label: 'Reveal now', run: () => call('reveal', { force: true }) })
                  : call('reveal', {}))}>
                Reveal results
              </Action>
            )}
          </div>
        )}
        </section>
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.label}
        onConfirm={() => { confirm.run(); setConfirm(null); }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
