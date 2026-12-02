import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRoom } from '../../context/RoomContext';
import { useAuth } from '../../context/AuthContext';
import { useChat } from '../../hooks/useChat';

const MAX_LENGTH = 500;

const ICONS = {
  chat:      'M4 5h16v11H9l-5 4V5Z',
  close:     'M6 6l12 12M18 6 6 18',
};

const Icon = ({ name }) => (
  <svg className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.8"
       strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24" aria-hidden="true">
    <path d={ICONS[name]} />
  </svg>
);

const IconButton = ({ icon, label, children, ...props }) => (
  <button type="button" aria-label={label} title={label}
    className="relative flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-lg border border-white/[0.08] text-white/50 transition hover:text-white"
    {...props}>
    <Icon name={icon} />
    {children}
  </button>
);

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

// The room's text chat: a button for the top bar and a side panel.
export default function ChatDock() {
  const { room } = useRoom();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);

  const myUserId = String(user?.id ?? '');
  const chat = useChat(room?.code, myUserId, open);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <IconButton icon="chat" label="Chat" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {chat.unread > 0 && (
          <span className="absolute -right-1.5 -top-1.5 min-w-[16px] rounded-full bg-bid-red px-1 text-[9px] font-bold leading-4 text-[#fff]">
            {chat.unread > 99 ? '99+' : chat.unread}
          </span>
        )}
      </IconButton>

      {createPortal(
        <aside aria-label="Room chat" hidden={!open}
          className={`fixed right-0 top-[52px] z-[45] w-full flex-col border-l border-white/[0.08] bg-surface shadow-2xl sm:w-96 md:bottom-0 bottom-[calc(58px+env(safe-area-inset-bottom))] ${
            open ? 'flex' : 'hidden'
          }`}>
          <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
            <p className="text-sm font-black text-white">Room chat</p>
            <IconButton icon="close" label="Close chat" onClick={() => setOpen(false)} />
          </div>

          <Messages chat={chat} myUserId={myUserId} />
        </aside>,
        document.body,
      )}
    </>
  );
}
