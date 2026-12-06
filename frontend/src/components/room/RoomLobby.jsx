import React, { useState, useEffect } from 'react';
import { useRoom }   from '../../context/RoomContext';
import { useSocket } from '../../context/SocketContext';
import { useAuth }   from '../../context/AuthContext';
import { useResume } from '../../hooks/useResume';
import api           from '../../services/api';
import ConfirmDialog from '../common/ConfirmDialog';
import { TeamLogo } from '../common/Logos';
import { textOn } from '../../utils/teamColors';
import TradingRule from './TradingRule';

const UserRow = ({ user, isHost, isMe, onKick, canKick, teamAssignments }) => {
  const assignment = Object.entries(teamAssignments).find(([uid]) => uid === user.userId)?.[1];
  return (
    <div className={`flex items-center justify-between px-3 py-2 border transition
      ${isMe ? 'bg-white/[0.04] border-white' : 'border-white/[0.14]'}`}>
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center
                        font-bold text-sm text-white uppercase">
          {user.username[0]}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-lg font-semibold text-white">{user.username}</span>
          {isMe && <span className="text-[12px] text-white/30">(you)</span>}
          {assignment && (
            <span className="text-[12px] font-bold px-2 py-0.5 rounded-full"
              style={{ background: assignment.color, color: textOn(assignment.color) }}>
              {assignment.shortName}
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {isHost && (
          <span className="flex items-center gap-1 text-[12px] font-black tracking-widest
                           text-gold-bright bg-gold-bright/10 border border-gold-bright/25
                           px-2 py-1 rounded-full uppercase">
            HOST
          </span>
        )}
        {canKick && !isHost && !isMe && (
          <button onClick={() => onKick(user.socketId)}
            className="text-[12px] font-semibold text-bid-red/60 hover:text-bid-red
                       border border-bid-red/20 hover:border-bid-red/40
                       px-2.5 py-1 transition">
            Kick
          </button>
        )}
      </div>
    </div>
  );
};

const TeamCard = ({ team, takenBy, isMyTeam, onPick }) => {
  const isTaken = !!takenBy && !isMyTeam;
  return (
    <button
      onClick={() => !isTaken && onPick(team)}
      disabled={isTaken}
      className={`relative min-w-0 border-2 p-3 lg:px-2 text-left transition
        ${isMyTeam
          ? 'border-white'
          : isTaken
          ? 'border-white/[0.1] opacity-35 cursor-not-allowed'
          : 'border-white/[0.14] hover:border-white cursor-pointer'
        }`}
      style={isMyTeam ? { background: team.color + '26' } : {}}
    >
      <div className="mb-2.5 h-1.5 w-full" style={{ background: team.color }} />
      <TeamLogo shortName={team.shortName} className="mb-2 h-14 w-full lg:h-[min(88px,9.5vh)]" />
      <p className="font-bebas text-2xl leading-none text-white">{team.shortName}</p>
      <p className="text-white/60 text-[13px] leading-tight line-clamp-2 mt-0.5">{team.name}</p>
      {takenBy && (
        <p className="mt-1.5 truncate text-[13px] font-bold text-white">
          {isMyTeam ? '★ Your team' : takenBy}
        </p>
      )}
    </button>
  );
};

const Toast = ({ message, onDone }) => {
  useEffect(() => { const t = setTimeout(onDone, 3000); return () => clearTimeout(t); }, [onDone]);
  return (
    <div className="fixed bottom-20 right-4 md:bottom-6 md:right-6 z-50 bg-surface-2 border border-white/[0.1]
                    text-white text-sm px-4 py-3 rounded-xl shadow-2xl animate-fade-in">
      {message}
    </div>
  );
};

export default function RoomLobby() {
  const { room, teamAssignments, leaveRoom, kickUser, removeAbsentUser, pickTeam } = useRoom();
  const { socket } = useSocket();
  const { user }   = useAuth();

  const [copied,        setCopied]       = useState(false);
  const [toasts,        setToasts]       = useState([]);
  const [allTeams,      setAllTeams]     = useState([]);
  const [auctionStatus, setAuctionStatus]= useState(null);
  const [toRemove,      setToRemove]     = useState(null); // offline user awaiting confirmation

  const mySocketId = socket?.id;
  const amHost     = user?.id != null && room?.hostUserId === String(user.id);
  const myAssignment = user ? teamAssignments[user.id] : null;

  useResume(() => {
    if (!room?.code) return;
    api.get('/teams', { params: { roomCode: room.code } }).then((r) => setAllTeams(r.data)).catch(() => {});
    api.get('/auction/session', { params: { roomCode: room.code } }).then((r) => setAuctionStatus(r.data?.status ?? null)).catch(() => {});
  });

  useEffect(() => {
    if (room?.code) {
      api.get('/teams', { params: { roomCode: room.code } })
        .then(r => setAllTeams(r.data))
        .catch(() => {});
    }
    setAuctionStatus(null);
    if (room?.code) {
      api.get('/auction/session', { params: { roomCode: room.code } })
        .then(r => setAuctionStatus(r.data?.status ?? null))
        .catch(() => {});
    }
  }, [room?.code]);

  useEffect(() => {
    if (!socket) return;
    const onStatus    = ({ status }) => setAuctionStatus(status);
    const onCompleted = () => setAuctionStatus('completed');
    socket.on('auction:status',    onStatus);
    socket.on('auction:completed', onCompleted);
    return () => { socket.off('auction:status', onStatus); socket.off('auction:completed', onCompleted); };
  }, [socket]);

  const takenMap = {};
  Object.values(teamAssignments).forEach(a => { takenMap[a.teamId] = a.claimedBy; });

  useEffect(() => {
    if (!socket) return;
    const add = (msg) => setToasts(p => [...p, { id: Date.now(), msg }]);
    socket.on('room:userJoined', ({ user: u }) => add(`${u.username} joined`));
    socket.on('room:userLeft',   ({ username }) => add(`${username} left`));
    return () => { socket.off('room:userJoined'); socket.off('room:userLeft'); };
  }, [socket]);

  const copyCode = () => {
    navigator.clipboard.writeText(room.code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const auctionStarted = auctionStatus === 'active' || auctionStatus === 'paused' || auctionStatus === 'completed';
  // Once it has started you cannot switch; without a team you can still claim a free one.
  const auctionLocked = auctionStarted && !!myAssignment;
  const handlePickTeam = (team) => {
    if (auctionLocked) return;
    pickTeam({ teamId: team._id, name: team.name, shortName: team.shortName, color: team.color });
  };

  if (!room) return null;

  // People who left or lost connection but still hold a team.
  const onlineIds = new Set(room.users.map(u => u.userId));
  const absent = Object.entries(teamAssignments).filter(([userId]) => !onlineIds.has(userId));

  return (
    // Wide screens: teams on the left, the room and its people on the right.
    <div className="flex w-full flex-col gap-4 lg:grid lg:h-full lg:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)] lg:grid-rows-[auto_minmax(0,1fr)_auto]">

      {/* Room code */}
      <div className="panel p-4 lg:col-start-2 lg:row-start-1">
        <p className="section-title mb-2 text-center">Room Code</p>
        <div className="flex items-center justify-center gap-4">
          <span className="font-bebas text-6xl leading-none tracking-[6px] text-white">{room.code}</span>
          <button onClick={copyCode}
            className={`flex items-center gap-1.5 text-xs font-bold tracking-wider
                        border px-3 py-2 rounded-lg transition
                        ${copied ? 'border-neon/30 text-neon bg-neon/10' : 'border-white text-white hover:bg-white/[0.06]'}`}>
            {copied ? '✓ COPIED' : 'COPY'}
          </button>
        </div>
        <p className="text-white/60 text-sm text-center mt-2">Share this code with others to join</p>
      </div>

      {/* Team picker */}
      <div data-testid="lobby-teams" className={`panel custom-scrollbar p-4 md:p-5 lg:col-start-1 lg:row-span-3 lg:row-start-1 lg:max-h-full lg:min-h-0 lg:self-start lg:overflow-y-auto ${auctionLocked ? 'opacity-80' : ''}`}>
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <p className="section-title">Pick Your Team</p>
            {auctionLocked && (
              <span className="text-[12px] font-black tracking-widest text-gold-bright
                               bg-gold-bright/10 border border-gold-bright/25 px-2 py-0.5 rounded-full uppercase">
                Locked
              </span>
            )}
          </div>
          {myAssignment && (
            <span className="flex items-center gap-1.5 text-sm font-bold text-white">
              <span className="h-3 w-3" style={{ background: myAssignment.color }} />{myAssignment.shortName}
            </span>
          )}
        </div>

        {allTeams.length === 0 ? (
          <p className="text-white/25 text-sm text-center py-4">Loading teams…</p>
        ) : (
          <div className={`grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-5 gap-2 ${auctionLocked ? 'pointer-events-none' : ''}`}>
            {allTeams.map(team => (
              <TeamCard key={team._id} team={team}
                takenBy={takenMap[team._id] ?? null}
                isMyTeam={myAssignment?.teamId === team._id}
                onPick={handlePickTeam}
              />
            ))}
          </div>
        )}

        <div className="mt-4">
          <TradingRule mode={room.tradingMode} amHost={amHost} locked={auctionStarted} />
        </div>

        <p className="text-white/60 text-base mt-4 text-center">
          {auctionLocked
            ? 'The auction has started, so teams cannot be switched.'
            : auctionStarted
            ? 'The auction has started. You can still take a free team, but not change it afterwards.'
            : amHost
            ? 'You are the host — pick your team, then share the code.'
            : 'Pick a team before the auction starts. First come, first served.'}
        </p>
      </div>

      {/* Users */}
      <div data-testid="lobby-users" className="panel custom-scrollbar p-4 lg:col-start-2 lg:row-start-2 lg:min-h-0 lg:overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <p className="section-title">Users in Room</p>
          <span className="text-sm text-white/70 bg-white/[0.05] px-2 py-0.5 rounded-full">
            {room.users.length} {room.users.length === 1 ? 'person' : 'people'}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          {room.users.map(u => (
            <UserRow key={u.socketId} user={u}
              isHost={u.socketId === room.hostId}
              isMe={u.socketId === mySocketId}
              canKick={amHost}
              onKick={kickUser}
              teamAssignments={teamAssignments}
            />
          ))}
        </div>

        {absent.length > 0 && (
          <div className="mt-4">
            <p className="section-title mb-2">Offline · team reserved</p>
            <div className="flex flex-col gap-2">
              {absent.map(([userId, assignment]) => (
                <div key={userId}
                  className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-dashed border-white/[0.1]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-sm font-semibold text-white/60 truncate">{assignment.claimedBy}</span>
                    <span className="flex-shrink-0 text-[12px] font-bold px-2 py-0.5 rounded-full"
                      style={{ background: assignment.color, color: textOn(assignment.color) }}>
                      {assignment.shortName}
                    </span>
                  </div>
                  {amHost && (
                    <button onClick={() => setToRemove({ userId, ...assignment })}
                      className="flex-shrink-0 text-[13px] font-semibold text-bid-red/80 hover:text-bid-red
                                 border border-bid-red/25 hover:border-bid-red/40 px-3 py-1.5 rounded-full transition">
                      Remove
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={!!toRemove}
        title={`Remove ${toRemove?.claimedBy ?? 'user'}?`}
        message={`${toRemove?.shortName ?? 'Their team'} becomes free for someone else. Its players and purse stay as they are.`}
        confirmLabel="Remove"
        danger
        onConfirm={() => { removeAbsentUser(toRemove.userId); setToRemove(null); }}
        onCancel={() => setToRemove(null)}
      />

      {/* Leave */}
      <div className="lg:col-start-2 lg:row-start-3">
      <button onClick={leaveRoom}
        className="w-full border-2 border-bid-red text-bid-red hover:text-bid-red
                   hover:bg-bid-red/[0.07] hover:border-bid-red/40
                   font-bold py-3 transition text-base">
        Leave Room
      </button>
      <p className="mt-2 text-center text-sm text-white/60">
        Your team stays reserved unless the host removes you.
      </p>
      </div>

      {toasts.map(t => (
        <Toast key={t.id} message={t.msg} onDone={() => setToasts(p => p.filter(x => x.id !== t.id))} />
      ))}
    </div>
  );
}
