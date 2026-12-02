import React, { useState } from 'react';
import { useRoom } from '../../context/RoomContext';

const MODES = [
  {
    key: 'rated',
    title: 'With ratings',
    text: 'Players show their stats. After the auction the app scores and ranks every team.',
  },
  {
    key: 'blind',
    title: 'No ratings',
    text: 'Players show only name, role, nationality and price. After the auction every owner ranks the other teams.',
  },
];

export default function CreateRoomForm() {
  const { createRoom } = useRoom();
  const [mode, setMode] = useState('rated');

  return (
    <div className="border border-white/[0.08] bg-surface rounded-2xl p-6 flex flex-col gap-4">
      <div>
        <p className="text-[10px] font-black uppercase tracking-[2px] text-white/25 mb-1">Host</p>
        <h2 className="text-xl font-black text-white">Create a Room</h2>
        <p className="text-white/40 text-sm mt-1">Generate a unique code and invite others to join.</p>
      </div>

      <div role="radiogroup" aria-label="Room mode" className="flex flex-col gap-2">
        {MODES.map(({ key, title, text }) => (
          <button key={key} type="button" role="radio" aria-checked={mode === key}
            onClick={() => setMode(key)}
            className={`rounded-xl border p-3 text-left transition ${
              mode === key ? 'border-neon/60 bg-neon/[0.07]' : 'border-white/[0.08] hover:border-white/[0.2]'
            }`}>
            <p className={`text-sm font-bold ${mode === key ? 'text-neon' : 'text-white'}`}>{title}</p>
            <p className="mt-0.5 text-xs text-white/40">{text}</p>
          </button>
        ))}
      </div>

      <button
        onClick={() => createRoom(mode)}
        className="w-full bg-neon text-black font-bold py-3 rounded-xl transition
                   flex items-center justify-center gap-2
                   hover:brightness-110 hover:shadow-[0_0_24px_rgb(var(--neon)/.25)]"
      >
        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
        Create Room
      </button>
    </div>
  );
}
