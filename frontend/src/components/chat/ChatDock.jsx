import React, { useState, useEffect, useRef, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useRoom } from '../../context/RoomContext';
import { useAuth } from '../../context/AuthContext';
import { useChat } from '../../hooks/useChat';
import { useVoice } from '../../hooks/useVoice';

const MAX_LENGTH = 500;

const ICONS = {
  chat:      'M4 5h16v11H9l-5 4V5Z',
  mic:       'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3',
  micOff:    'M12 3a3 3 0 0 0-3 3v5a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3ZM5 11a7 7 0 0 0 14 0M12 18v3M4 4l16 16',
  sound:     'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H4zM17 14h3v6h-3z',
  soundOff:  'M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H4zM17 14h3v6h-3zM4 4l16 16',
  close:     'M6 6l12 12M18 6 6 18',
};

const Icon = ({ name }) => (
  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"
       strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

const IconButton = ({ icon, label, active, className = '', children, ...props }) => (
  <button type="button" aria-label={label} title={label}
    className={`relative flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border transition ${
      active ? 'border-bid-red/40 bg-bid-red/10 text-bid-red'
        : 'border-white/[0.08] text-white/50 hover:text-white'
    } ${className}`}
    {...props}>
    <Icon name={icon} />
    {children}
  </button>
);

// Plays one participant's audio.
const RemoteAudio = ({ stream, muted, volume, retry, onBlocked }) => {
  const ref = useRef(null);
  useEffect(() => {
    const element = ref.current;
    if (element.srcObject !== stream) element.srcObject = stream;
    element.play().catch((err) => { if (err.name === 'NotAllowedError') onBlocked(); });
  }, [stream, retry, onBlocked]);
  useEffect(() => { ref.current.volume = volume; }, [volume]);
  return <audio ref={ref} autoPlay playsInline muted={muted} />;
};

const Participant = ({ person, voice, amHost, volume, onVolume }) => {
  const isMe = person.socketId === voice.selfId;
  const inCall = voice.status === 'joined';
  const talking = voice.speaking.includes(person.socketId) && !person.muted && !person.hostMuted;
  const link = voice.links[person.socketId];
  const silent = person.muted || person.hostMuted;
  return (
    <li className="rounded-lg px-2 py-1.5">
      <div className="flex items-center gap-2">
        <span data-speaking={talking}
          className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full bg-surface-2 text-xs font-black uppercase text-white ring-2 ${
            talking ? 'ring-neon' : 'ring-transparent'
          }`}>
          {person.username.charAt(0)}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
          {person.username}{isMe && <span className="text-white/30"> (you)</span>}
        </span>
        {inCall && !isMe && link !== 'connected' && (
          <span className={`text-[10px] ${link === 'failed' ? 'text-bid-red' : 'text-white/30'}`}>
            {link === 'failed' ? 'cannot connect' : 'connecting…'}
          </span>
        )}
        {person.hostMuted && <span className="text-[10px] font-bold text-bid-red">muted by host</span>}
        {silent && <span className="text-bid-red" title="Microphone off"><Icon name="micOff" /></span>}
        {person.deafened && <span className="text-bid-red" title="Sound off"><Icon name="soundOff" /></span>}
        {amHost && !isMe && (
          <button type="button" onClick={() => voice.hostMute(person.socketId, !person.hostMuted)}
            className="flex-shrink-0 rounded-md border border-white/[0.1] px-2 py-1 text-[10px] font-bold text-white/50 hover:text-white">
            {person.hostMuted ? 'Unmute' : 'Mute'}
          </button>
        )}
      </div>
      {inCall && !isMe && (
        <input type="range" min="0" max="1" step="0.05" value={volume}
          aria-label={`Volume for ${person.username}`}
          onChange={(e) => onVolume(person.userId, Number(e.target.value))}
          className="ml-9 mt-1 block h-1 w-32 accent-current text-neon" />
      )}
    </li>
  );
};

const time = (value) => new Date(value).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const Messages = ({ chat, myUserId }) => {
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const list = useRef(null);
  const atBottom = useRef(true);

  // Follow new messages unless the reader has scrolled up.
  useEffect(() => {
    const element = list.current;
    const mine = chat.messages[chat.messages.length - 1]?.userId === myUserId;
    if (element && (atBottom.current || mine)) element.scrollTop = element.scrollHeight;
  }, [chat.messages, myUserId]);

  const submit = async (event) => {
    event.preventDefault();
    const value = text.trim();
    if (!value || sending) return;
    setSending(true);
    if (await chat.send(value)) setText('');
    setSending(false);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        className="custom-scrollbar min-h-0 flex-1 space-y-3 overflow-y-auto px-3 py-3">
        {chat.messages.length === 0 && <p className="text-sm text-white/30">No messages yet.</p>}
        {chat.messages.map((message) => (
          <div key={message._id}>
            <p className="text-xs">
              <span className={`font-bold ${message.userId === myUserId ? 'text-neon' : 'text-white'}`}>
                {message.username}
              </span>
              <span className="ml-2 text-[10px] text-white/25">{time(message.createdAt)}</span>
            </p>
            <p className="whitespace-pre-wrap break-words text-sm text-white/70">{message.text}</p>
          </div>
        ))}
      </div>
      {chat.error && <p role="alert" className="px-3 pb-1 text-xs text-bid-red">{chat.error}</p>}
      <form onSubmit={submit} className="flex gap-2 border-t border-white/[0.06] p-2">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX_LENGTH}
          placeholder="Message the room" aria-label="Message the room"
          className="min-w-0 flex-1 rounded-lg border border-white/[0.1] bg-surface-2 px-3 py-2 text-base text-white sm:text-sm" />
        <button type="submit" disabled={!text.trim() || sending}
          className="rounded-lg bg-neon px-4 py-2 text-sm font-bold text-black disabled:opacity-40">
          Send
        </button>
      </form>
    </div>
  );
};

// The room's chat and voice channel: buttons for the top bar and a side panel.
// It stays mounted while the user moves between tabs, so a call is not cut.
export default function ChatDock() {
  const { room } = useRoom();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [volumes, setVolumes] = useState({});
  const [blocked, setBlocked] = useState(false);
  const [retry, setRetry] = useState(0);

  const myUserId = String(user?.id ?? '');
  const chat = useChat(room?.code, myUserId, open);
  const voice = useVoice(room?.code);
  const amHost = room?.hostUserId === myUserId;
  const inCall = voice.status === 'joined';
  const onBlocked = useCallback(() => setBlocked(true), []);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      {inCall && (
        <IconButton icon={voice.muted ? 'micOff' : 'mic'} active={voice.muted}
          label={voice.muted ? 'Unmute microphone' : 'Mute microphone'}
          disabled={voice.hostMuted} onClick={voice.toggleMute} />
      )}
      <IconButton icon="chat" label="Chat and voice" aria-expanded={open}
        className={inCall ? 'ring-2 ring-neon' : ''} onClick={() => setOpen((o) => !o)}>
        {chat.unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 min-w-[16px] rounded-full bg-bid-red px-1 text-[9px] font-bold leading-4 text-[#fff]">
            {chat.unread > 99 ? '99+' : chat.unread}
          </span>
        )}
      </IconButton>

      {voice.participants.filter((p) => voice.streams[p.socketId]).map((p) => (
        <RemoteAudio key={p.socketId} stream={voice.streams[p.socketId]}
          muted={voice.deafened || p.hostMuted} volume={volumes[p.userId] ?? 1}
          retry={retry} onBlocked={onBlocked} />
      ))}

      {createPortal(
        <aside aria-label="Room chat" hidden={!open}
          className={`fixed right-0 top-[52px] z-[45] w-full flex-col border-l border-white/[0.08] bg-surface shadow-2xl sm:w-96 md:bottom-0 bottom-[calc(58px+env(safe-area-inset-bottom))] ${
            open ? 'flex' : 'hidden'
          }`}>
          <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
            <p className="text-sm font-black text-white">Room chat</p>
            <IconButton icon="close" label="Close chat" onClick={() => setOpen(false)} />
          </div>

          <section className="border-b border-white/[0.06] px-2 py-2">
            <p className="px-1 text-[10px] font-black uppercase tracking-[3px] text-white/25">
              Voice channel · {voice.participants.length}
            </p>
            {voice.participants.length === 0 ? (
              <p className="px-1 py-2 text-xs text-white/30">Nobody is in voice.</p>
            ) : (
              <ul className="custom-scrollbar max-h-48 overflow-y-auto py-1">
                {voice.participants.map((person) => (
                  <Participant key={person.socketId} person={person} voice={voice} amHost={amHost}
                    volume={volumes[person.userId] ?? 1}
                    onVolume={(id, value) => setVolumes((v) => ({ ...v, [id]: value }))} />
                ))}
              </ul>
            )}
            {voice.error && <p role="alert" className="px-1 pb-2 text-xs text-bid-red">{voice.error}</p>}
            {blocked && inCall && (
              <button type="button" onClick={() => { setBlocked(false); setRetry((n) => n + 1); }}
                className="mb-2 w-full rounded-lg border border-neon/40 py-2 text-xs font-bold text-neon">
                Tap to turn on sound
              </button>
            )}
            {inCall ? (
              <div className="flex items-center gap-2 px-1">
                <IconButton icon={voice.muted ? 'micOff' : 'mic'} active={voice.muted}
                  label={voice.muted ? 'Unmute' : 'Mute'} disabled={voice.hostMuted} onClick={voice.toggleMute} />
                <IconButton icon={voice.deafened ? 'soundOff' : 'sound'} active={voice.deafened}
                  label={voice.deafened ? 'Turn sound on' : 'Turn sound off'} onClick={voice.toggleDeafen} />
                <button type="button" onClick={voice.leave}
                  className="ml-auto rounded-lg bg-bid-red px-4 py-2 text-xs font-bold text-[#fff] hover:brightness-110">
                  Leave voice
                </button>
              </div>
            ) : (
              <button type="button" onClick={voice.join} disabled={voice.status === 'joining'}
                className="w-full rounded-lg bg-neon py-2 text-sm font-bold text-black hover:brightness-110 disabled:opacity-50">
                {voice.status === 'joining' ? 'Joining…' : 'Join voice'}
              </button>
            )}
            {voice.hostMuted && (
              <p className="px-1 pt-2 text-xs text-bid-red">The host has muted your microphone.</p>
            )}
          </section>

          <Messages chat={chat} myUserId={myUserId} />
        </aside>,
        document.body,
      )}
    </>
  );
}
