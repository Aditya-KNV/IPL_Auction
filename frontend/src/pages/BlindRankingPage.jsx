import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRoom } from '../context/RoomContext';
import { useAuth } from '../context/AuthContext';
import { useSocket } from '../context/SocketContext';
import api from '../services/api';
import ConfirmDialog from '../components/common/ConfirmDialog';

const EMPTY = { auctionEnded: false, open: false, teams: [], myTeamId: null, myVote: null, voted: [], expected: [], result: null };
// Events after which the voting status may have changed.
const EVENTS = ['blind:updated', 'auction:completed', 'auction:status', 'trade:updated', 'connect'];

const Swatch = ({ color }) => (
  <span className="inline-block h-3 w-3 flex-shrink-0 rounded-full" style={{ background: color }} />
);

const Notice = ({ children }) => (
  <div className="rounded-xl border border-white/[0.06] bg-surface p-4 text-sm text-white/50">{children}</div>
);

const ArrowButton = ({ label, disabled, onClick, children }) => (
  <button type="button" aria-label={label} title={label} disabled={disabled} onClick={onClick}
    className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.1] text-white/60 hover:text-white disabled:opacity-25">
    {children}
  </button>
);

// Rooms without ratings: every owner ranks the other teams; the host reveals
// the combined order.
export default function BlindRankingPage() {
  const { room } = useRoom();
  const { user } = useAuth();
  const { socket } = useSocket();
  const [data, setData] = useState(EMPTY);
  const [order, setOrder] = useState(null); // my unsaved ordering
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const latest = useRef(0);

  const amHost = user?.id != null && room?.hostUserId === String(user.id);

  const refresh = useCallback(async () => {
    if (!room?.code) return;
    latest.current += 1;
    const request = latest.current;
    try {
      const res = await api.get('/ranking/blind', { params: { roomCode: room.code } });
      if (request !== latest.current) return;
      setData(res.data);
    } catch (err) {
      if (request !== latest.current) return;
      setError(err.response?.data?.message ?? 'Could not load the ranking.');
    }
  }, [room?.code]);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    if (!socket) return undefined;
    EVENTS.forEach((event) => socket.on(event, refresh));
    return () => EVENTS.forEach((event) => socket.off(event, refresh));
  }, [socket, refresh]);

  const { teams, myTeamId, result } = data;
  const byId = Object.fromEntries(teams.map((t) => [t._id, t]));
  const others = teams.filter((t) => t._id !== myTeamId).map((t) => t._id);
  // My saved ranking, or the order being worked on; teams that no longer exist are dropped.
  const current = (order ?? data.myVote ?? others).filter((id) => byId[id] && id !== myTeamId);
  const list = [...current, ...others.filter((id) => !current.includes(id))];

  const move = (index, step) => {
    const next = [...list];
    [next[index], next[index + step]] = [next[index + step], next[index]];
    setOrder(next);
  };

  const call = async (path, body) => {
    setBusy(true);
    setError('');
    try {
      await api.post(path, { roomCode: room.code, ...body });
      return true;
    } catch (err) {
      setError(err.response?.data?.message ?? 'Something went wrong. Please try again.');
      return false;
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const save = async () => {
    if (await call('/ranking/blind/vote', { order: list })) setOrder(null);
  };

  const waiting = data.expected.filter((id) => !data.voted.includes(id));
  const voters = data.voted.filter((id) => byId[id]);

  return (
    <div className="mx-auto w-full max-w-2xl space-y-5 p-4 md:p-6">
      <div>
        <h1 className="text-xl font-black text-white">Team ranking</h1>
        <p className="mt-1 text-sm text-white/40">
          Every owner ranks all the other teams, best first. The team with the best average place is on top.
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-bid-red/25 bg-bid-red/10 p-3 text-sm text-bid-red">{error}</div>
      )}

      {result ? (
        <div className="overflow-hidden rounded-xl border border-white/[0.06] bg-surface">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-left text-[10px] uppercase tracking-wider text-white/30">
                <th className="px-3 py-2">#</th>
                <th className="px-3 py-2">Team</th>
                <th className="px-3 py-2 text-right">Average</th>
                <th className="px-3 py-2 text-right">1st places</th>
              </tr>
            </thead>
            <tbody>
              {result.rows.map((row) => (
                <tr key={row.teamId}
                  className={`border-b border-white/[0.04] ${row.teamId === myTeamId ? 'bg-neon/[0.06]' : ''}`}>
                  <td className="px-3 py-2 font-black text-white">{row.position}</td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2 text-white">
                      <Swatch color={row.color} />
                      <span className="truncate font-semibold">{row.name}</span>
                    </span>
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
            Average place from {result.voters} ranking{result.voters === 1 ? '' : 's'}; the number in brackets is how many owners ranked the team.
          </p>
        </div>
      ) : !data.auctionEnded ? (
        <Notice>Ranking opens when the auction has ended and the host has closed trading.</Notice>
      ) : !data.open ? (
        <Notice>Waiting for the host to close trading in the Teams tab.</Notice>
      ) : (
        <>
          {myTeamId ? (
            <div className="space-y-2">
              <p className="text-[10px] font-black uppercase tracking-[3px] text-white/25">
                Your ranking — best first
              </p>
              {list.map((id, index) => (
                <div key={id} className="flex items-center gap-3 rounded-xl border border-white/[0.06] bg-surface p-2">
                  <span className="w-6 text-center text-sm font-black tabular-nums text-neon">{index + 1}</span>
                  <Swatch color={byId[id].color} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">{byId[id].name}</span>
                  <ArrowButton label={`Move ${byId[id].name} up`} disabled={index === 0} onClick={() => move(index, -1)}>▲</ArrowButton>
                  <ArrowButton label={`Move ${byId[id].name} down`} disabled={index === list.length - 1} onClick={() => move(index, 1)}>▼</ArrowButton>
                </div>
              ))}
              <button type="button" disabled={busy || list.length === 0} onClick={save}
                className="w-full rounded-xl bg-neon py-3 text-sm font-bold text-black hover:brightness-110 disabled:opacity-40">
                {data.myVote ? (order ? 'Update ranking' : 'Ranking saved — change it above to update') : 'Submit ranking'}
              </button>
            </div>
          ) : (
            <Notice>Pick a team in the Lobby tab to take part. You can still watch the results.</Notice>
          )}

          <div className="rounded-xl border border-white/[0.06] bg-surface p-3 text-sm">
            <p className="font-bold text-white">
              {voters.length} of {data.expected.length} owners have ranked
            </p>
            {waiting.length > 0 && (
              <p className="mt-1 text-xs text-white/40">
                Waiting for: {waiting.map((id) => byId[id]?.shortName ?? '?').join(', ')}
              </p>
            )}
          </div>

          {amHost && (
            <button type="button" disabled={busy || voters.length === 0}
              onClick={() => (waiting.length ? setConfirm(true) : call('/ranking/blind/reveal', {}))}
              className="w-full rounded-xl border border-gold-bright/40 py-3 text-sm font-bold text-gold-bright hover:border-gold-bright disabled:opacity-40">
              Reveal results
            </button>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirm}
        title="Reveal without everyone?"
        message={`${waiting.length} owner(s) have not ranked yet. Their ranking will not count, and nobody can change theirs after the reveal.`}
        confirmLabel="Reveal now"
        onConfirm={() => { setConfirm(false); call('/ranking/blind/reveal', { force: true }); }}
        onCancel={() => setConfirm(false)}
      />
    </div>
  );
}
