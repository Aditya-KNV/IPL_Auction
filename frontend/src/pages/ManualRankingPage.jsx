import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRoom } from '../context/RoomContext';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import ConfirmDialog from '../components/common/ConfirmDialog';
import LineupGrid from '../components/teams/LineupGrid';
import LineupEditor from '../components/teams/LineupEditor';
import RankingList from '../components/teams/RankingList';
import { TeamCard } from './RankingPage';
const ROLE_ORDER = ['Wicket-Keeper', 'Batsman', 'All-Rounder', 'Bowler'];

const EMPTY = {
  ready: false, auctionEnded: false, locked: false, teams: [], myTeamId: null, lineups: {},
  scores: null, myVote: null, voted: [], expected: [], result: null,
};
// Events after which something shown here may have changed.
const EVENTS = ['ranking:manual-updated', 'auction:completed', 'auction:status', 'trade:updated', 'room:teams-updated', 'connect'];

const byRole = (a, b) => (ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)) || a.name.localeCompare(b.name);

const Swatch = ({ color }) => (
  <span className="inline-block h-3 w-3 flex-shrink-0 rounded-full" style={{ background: color }} />
);
const Heading = ({ children }) => (
  <h2 className="text-[10px] font-black uppercase tracking-[3px] text-white/30">{children}</h2>
);
const Notice = ({ children }) => (
  <div className="rounded-xl border border-white/[0.06] bg-surface p-4 text-sm text-white/50">{children}</div>
);
const Action = ({ primary, className = '', ...props }) => (
  <button type="button"
    className={`rounded-xl px-4 py-2.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
      primary ? 'bg-neon text-black hover:brightness-110' : 'border border-white/[0.12] text-white/70 hover:text-white'
    } ${className}`}
    {...props} />
);

// The machine's full breakdown of every hand-picked line-up, as in machine ranking.
function MachineScores({ scores }) {
  const [mode, setMode] = useState('playing12');
  const rows = scores[mode];

  return (
    <div className="mx-auto max-w-2xl space-y-3">
      <div className="flex gap-1 rounded-xl border border-white/[0.06] bg-surface p-1">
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
        : rows.map((row) => {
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
        })}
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
          ? 'Line-ups open when the host closes trading in the Teams tab.'
          : 'Line-ups open when the auction has ended and the host has closed trading.'}
      </Notice>
    );
  }

  return (
    <div className="space-y-6">
      {error && (
        <div role="alert" className="rounded-xl border border-bid-red/25 bg-bid-red/10 p-3 text-sm text-bid-red">{error}</div>
      )}

      {!locked && (
        <section className="space-y-2">
          <Heading>Your line-up</Heading>
          {mine?.players.length
            ? <LineupEditor key={`${myTeamId}:${mine.players.length}`} squad={mine.players} saved={saved} busy={busy}
                onSave={(lineup) => call('lineup', lineup)} Action={Action} />
            : <Notice>{mine ? 'Your squad is empty.' : 'Pick a team in the Lobby tab to build a line-up.'}</Notice>}
        </section>
      )}

      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Heading>All teams · {savedCount} line-up{savedCount === 1 ? '' : 's'} saved{locked ? ' · locked' : ''}</Heading>
          {amHost && !result && (
            <div className="flex gap-2">
              {locked && (
                <Action primary disabled={busy} onClick={() => call('score', {})}>
                  {scores ? 'Score again' : 'Machine score these line-ups'}
                </Action>
              )}
              <Action disabled={busy || (!locked && !savedCount)}
                onClick={() => setConfirm(locked
                  ? { title: 'Unlock line-ups?', message: 'Owners can change line-ups again. Rankings already submitted and machine scores are cleared.', label: 'Unlock', run: () => call('lock', { locked: false }) }
                  : { title: 'Lock line-ups?', message: `${missing.length ? `${names(missing)} ${missing.length === 1 ? 'has' : 'have'} not submitted a line-up yet. ` : ''}Nobody can change a line-up after this unless you unlock them. Voting then opens.`, label: 'Lock', run: () => call('lock', { locked: true }) })}>
                {locked ? 'Unlock line-ups' : 'Lock line-ups'}
              </Action>
            </div>
          )}
          {amHost && result && locked && (
            <Action primary disabled={busy} onClick={() => call('score', {})}>
              {scores ? 'Score again' : 'Machine score these line-ups'}
            </Action>
          )}
        </div>
        {amHost && (
          <p role="status" className="rounded-xl border border-white/[0.07] bg-surface px-3 py-2 text-sm text-white/60">
            <b className={missing.length ? 'text-gold-bright' : 'text-neon'}>{submitted.length} of {data.expected.length}</b>
            {' '}players have submitted their line-up
            {missing.length > 0 && ` · waiting for ${names(missing)}`}
          </p>
        )}
        <LineupGrid cards={cards} myTeamId={myTeamId} />
      </section>

      {scores && (
        <section className="space-y-2">
          <Heading>Machine scores of these line-ups</Heading>
          <MachineScores scores={scores} />
        </section>
      )}

      <section className="space-y-2">
        <Heading>Owners’ ranking</Heading>
        {result ? (
          <div className="overflow-x-auto rounded-xl border border-white/[0.07] bg-surface">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-white/[0.08] text-left text-[10px] uppercase tracking-wider text-white/30">
                  <th className="px-3 py-2">#</th>
                  <th className="px-3 py-2">Team</th>
                  <th className="px-3 py-2 text-right">Average place</th>
                  <th className="px-3 py-2 text-right">1st places</th>
                </tr>
              </thead>
              <tbody>
                {result.rows.map((row) => (
                  <tr key={row.teamId} className={`border-b border-white/[0.04] ${row.teamId === myTeamId ? 'bg-neon/[0.06]' : ''}`}>
                    <td className="px-3 py-2 font-black text-white">{row.position}</td>
                    <td className="px-3 py-2">
                      <span className="flex items-center gap-2 font-semibold text-white"><Swatch color={row.color} />{row.name}</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-white/70">
                      {row.average ?? '—'}<span className="text-white/25"> ({row.votes})</span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums text-white/70">{row.firstPlaces}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-3 py-2 text-[11px] text-white/30">
              From {result.voters} ranking{result.voters === 1 ? '' : 's'}; in brackets, how many owners ranked the team.
            </p>
          </div>
        ) : !locked ? (
          <Notice>Voting opens when the host locks the line-ups.</Notice>
        ) : (
          <div className="mx-auto max-w-2xl space-y-2">
            {myTeamId ? (
              <>
                <p className="text-xs text-white/40">Rank every other team, best first. Drag ⠿ or use ▲ ▼.</p>
                <RankingList ranking={ranking} teams={byId} onChange={setOrder} />
                <Action primary className="w-full" disabled={busy}
                  onClick={async () => { if (await call('vote', { order: ranking })) setOrder(null); }}>
                  {!data.myVote ? 'Submit ranking' : order ? 'Update ranking' : 'Ranking saved — change it above to update'}
                </Action>
              </>
            ) : (
              <Notice>Pick a team in the Lobby tab to take part.</Notice>
            )}
            <p className="text-sm text-white/50">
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
