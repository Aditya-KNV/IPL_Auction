import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRoom } from '../context/RoomContext';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import ConfirmDialog from '../components/common/ConfirmDialog';
import LineupGrid from '../components/teams/LineupGrid';
import { isOverseasPlayer } from '../utils/playerDisplay';

const XI_SIZE = 11;
const SUB_COUNT = 4;
const MAX_OVERSEAS = 4; // same as the server
const ROLE_SHORT = { Batsman: 'BAT', Bowler: 'BWL', 'All-Rounder': 'AR', 'Wicket-Keeper': 'WK' };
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

// Choose 11 starters and 4 subs; everyone left over is the bench.
function LineupEditor({ squad, saved, busy, onSave }) {
  const [draft, setDraft] = useState(null); // { playerId: 'xi' | 'sub' } while editing
  const fromSaved = () => Object.fromEntries([
    ...(saved?.xi ?? []).map((id) => [id, 'xi']),
    ...(saved?.subs ?? []).map((id) => [id, 'sub']),
  ]);
  const picks = draft ?? fromSaved();
  const need = {
    xi: Math.min(XI_SIZE, squad.length),
    sub: Math.min(SUB_COUNT, squad.length - Math.min(XI_SIZE, squad.length)),
  };
  const chosen = (kind) => squad.filter((p) => picks[p._id] === kind).map((p) => p._id);
  const xi = chosen('xi');
  const subs = chosen('sub');
  const overseas = squad.filter((p) => picks[p._id] === 'xi' && isOverseasPlayer(p)).length;
  const complete = xi.length === need.xi && subs.length === need.sub && overseas <= MAX_OVERSEAS;

  const set = (id, kind) => {
    const next = { ...picks };
    if (next[id] === kind) delete next[id];
    else next[id] = kind;
    setDraft(next);
  };

  const save = async () => {
    if (await onSave({ xi, subs })) setDraft(null);
  };

  const PickButton = ({ id, kind, label }) => {
    const on = picks[id] === kind;
    const full = !on && (kind === 'xi' ? xi.length >= need.xi : subs.length >= need.sub);
    return (
      <button type="button" aria-pressed={on} disabled={full} onClick={() => set(id, kind)}
        className={`h-8 w-11 rounded-lg border text-[11px] font-black transition disabled:opacity-20 ${
          on ? 'border-neon bg-neon text-black' : 'border-white/[0.12] text-white/50'
        }`}>
        {label}
      </button>
    );
  };

  return (
    <div className="rounded-xl border border-white/[0.07] bg-surface p-3">
      <p className="mb-2 text-xs text-white/50">
        Starters <b className="text-neon">{xi.length}/{need.xi}</b> · Subs <b className="text-neon">{subs.length}/{need.sub}</b>
        {' '}· Overseas in 11 <b className={overseas > MAX_OVERSEAS ? 'text-bid-red' : 'text-neon'}>{overseas}/{MAX_OVERSEAS}</b>
        {' '}· The rest are your bench.
      </p>
      <ul className="grid grid-cols-1 gap-1 md:grid-cols-2">
        {[...squad].sort(byRole).map((player) => (
          <li key={player._id} className="flex items-center gap-2 rounded-lg bg-white/[0.03] px-2 py-1">
            <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
              {player.name}
              {isOverseasPlayer(player) && <span className="ml-1 text-xs text-sky-400">✈</span>}
            </span>
            <span className="text-[9px] font-bold text-white/35">{ROLE_SHORT[player.role]}</span>
            <PickButton id={player._id} kind="xi" label="XI" />
            <PickButton id={player._id} kind="sub" label="SUB" />
          </li>
        ))}
      </ul>
      <div className="mt-3 flex gap-2">
        <Action primary className="flex-1" disabled={busy || !complete || (!draft && !!saved)} onClick={save}>
          {!draft && saved ? 'Line-up saved' : 'Save line-up'}
        </Action>
        {draft && <Action onClick={() => setDraft(null)}>Undo changes</Action>}
      </div>
    </div>
  );
}

function ScoreTable({ title, rows, myTeamId, showBench }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-white/[0.07] bg-surface">
      <p className="px-3 pt-2 text-xs font-black text-white">{title}</p>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-white/[0.08] text-left text-[10px] uppercase tracking-wider text-white/30">
            <th className="px-3 py-2">#</th>
            <th className="px-3 py-2">Team</th>
            <th className="px-3 py-2">Best sub</th>
            <th className="px-2 py-2 text-right">Bat</th>
            <th className="px-2 py-2 text-right">Bowl</th>
            {showBench && <th className="px-2 py-2 text-right">Bench</th>}
            <th className="px-3 py-2 text-right">Score</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.teamId} className={`border-b border-white/[0.04] ${row.teamId === myTeamId ? 'bg-neon/[0.06]' : ''}`}>
              <td className="px-3 py-2 font-black text-white">{row.position}</td>
              <td className="px-3 py-2">
                <span className="flex items-center gap-2 font-semibold text-white"><Swatch color={row.color} />{row.shortName}</span>
              </td>
              <td className="px-3 py-2 text-white/60">{row.impactSub?.name ?? '—'}</td>
              <td className="px-2 py-2 text-right tabular-nums text-white/60">{row.batting}</td>
              <td className="px-2 py-2 text-right tabular-nums text-white/60">{row.bowling}</td>
              {showBench && <td className="px-2 py-2 text-right tabular-nums text-white/60">{row.bench}</td>}
              <td className="px-3 py-2 text-right font-black tabular-nums text-neon">{row.score}</td>
            </tr>
          ))}
        </tbody>
      </table>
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
    const list = (ids) => (ids ?? []).map((id) => players[id]).filter(Boolean).sort(byRole);
    const used = new Set([...(lineup?.xi ?? []), ...(lineup?.subs ?? [])]);
    const row = scores?.playing12.find((r) => r.teamId === team._id);
    const picked = list(lineup?.subs);
    return {
      team,
      starters: list(lineup?.xi),
      subs: picked,
      bench: team.players.filter((p) => !used.has(p._id)).sort(byRole),
      note: row ? row.score : null,
      highlight: row?.impactSub?._id,
    };
  });

  // Owner voting: all teams but my own, best first.
  const others = teams.filter((t) => t._id !== myTeamId).map((t) => t._id);
  const current = (order ?? data.myVote ?? others).filter((id) => byId[id] && id !== myTeamId);
  const ranking = [...current, ...others.filter((id) => !current.includes(id))];
  const move = (index, step) => {
    const next = [...ranking];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    setOrder(next);
  };
  const waiting = data.expected.filter((id) => !data.voted.includes(id));
  const savedCount = Object.keys(lineups).length;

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
                onSave={(lineup) => call('lineup', lineup)} />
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
                  : { title: 'Lock line-ups?', message: 'Nobody can change a line-up after this unless you unlock them. Voting then opens.', label: 'Lock', run: () => call('lock', { locked: true }) })}>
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
        <LineupGrid cards={cards} myTeamId={myTeamId} />
      </section>

      {scores && (
        <section className="space-y-2">
          <Heading>Machine scores of these line-ups</Heading>
          <ScoreTable title="Playing 12 (11 + best sub)" rows={scores.playing12} myTeamId={myTeamId} />
          <ScoreTable title="Squad rating (with bench)" rows={scores.squad} myTeamId={myTeamId} showBench />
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
                <p className="text-xs text-white/40">Rank every other team, best first.</p>
                {ranking.map((id, index) => (
                  <div key={id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-surface p-2">
                    <span className="w-6 text-center text-sm font-black tabular-nums text-neon">{index + 1}</span>
                    <Swatch color={byId[id].color} />
                    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
                      {byId[id].name}
                      {byId[id].owner && <span className="ml-1.5 text-xs font-normal text-white/35">{byId[id].owner}</span>}
                    </span>
                    {[['▲', -1, 'up', index === 0], ['▼', 1, 'down', index === ranking.length - 1]].map(([icon, step, word, off]) => (
                      <button key={word} type="button" disabled={off} aria-label={`Move ${byId[id].name} ${word}`}
                        onClick={() => move(index, step)}
                        className="h-9 w-9 rounded-lg border border-white/[0.1] text-white/60 hover:text-white disabled:opacity-25">
                        {icon}
                      </button>
                    ))}
                  </div>
                ))}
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
              {waiting.length > 0 && ` · waiting for ${waiting.map((id) => byId[id]?.shortName ?? '?').join(', ')}`}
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
