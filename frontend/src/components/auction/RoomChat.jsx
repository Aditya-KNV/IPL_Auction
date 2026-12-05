import React, { useState } from 'react';
import { COMMON_SLOTS, EMOJIS, TEAM_SLOTS, stickerUrl } from '../../utils/stickers';

// My team's stickers, the common ones, emoji and a comment box. What gets sent floats
// up the screen in ReactionWave.
export default function RoomChat({ chat, myTeam, see, onToggle }) {
  const { error, send } = chat;
  const [draft, setDraft] = useState('');

  const stickerButton = (slot, label, height) => (
    <button key={slot} type="button" onClick={() => post({ sticker: slot })} aria-label={label}
      className={`overflow-hidden border border-white bg-surface-3 transition active:scale-95 ${height}`}>
      <img src={stickerUrl(myTeam.shortName, slot)} alt="" loading="lazy"
        className="block h-full w-full object-cover object-[50%_25%]" />
    </button>
  );

  // Whatever is typed in the comment box goes along with a sticker or emoji.
  const post = async (reaction) => {
    const text = draft.trim();
    if (!reaction && !text) return;
    if (await send({ ...reaction, text })) setDraft('');
  };

  return (
    <div className="space-y-1.5">
      <div role="group" aria-label="What you see" className="flex items-center gap-1.5">
        <span className="text-sm font-bold text-white/70">You see</span>
        {[['reactions', 'Reactions'], ['stickers', 'Stickers']].map(([key, label]) => (
          <button key={key} type="button" role="switch" aria-checked={see[key]} aria-label={`Show ${label.toLowerCase()}`}
            onClick={() => onToggle(key)}
            className={`h-8 flex-1 border-2 border-white text-sm font-extrabold ${see[key] ? 'bg-neon text-black' : 'bg-surface text-white/60 line-through'}`}>
            {label}
          </button>
        ))}
      </div>
      {myTeam && (
        <>
          <div role="group" aria-label={`${myTeam.shortName} stickers`} className="grid grid-cols-4 gap-1.5">
            {TEAM_SLOTS.map((slot) => stickerButton(slot, `Send sticker ${slot + 1}`, 'h-[min(104px,12vh)]'))}
          </div>
          <div role="group" aria-label="Common stickers" className="grid grid-cols-4 gap-1.5">
            {COMMON_SLOTS.map((slot, i) => stickerButton(slot, `Send common sticker ${i + 1}`, 'h-[min(68px,7.5vh)]'))}
          </div>
          <div role="group" aria-label="Emoji reactions" className="grid grid-cols-8">
            {EMOJIS.map((emoji, index) => (
              <button key={emoji} type="button" onClick={() => post({ emoji: index })} aria-label={`Send ${emoji}`}
                className="h-9 text-2xl leading-none transition hover:scale-125 active:scale-95">
                {emoji}
              </button>
            ))}
          </div>
          <form className="flex gap-1.5" onSubmit={(event) => { event.preventDefault(); post(); }}>
            <input value={draft} onChange={(event) => setDraft(event.target.value)} maxLength={80}
              aria-label="Comment" placeholder="Add a comment"
              className="h-11 min-w-0 flex-1 border border-white bg-surface px-2.5 text-base text-white" />
            <button type="submit" className="h-11 bg-neon px-3.5 text-sm font-extrabold text-black">Send</button>
          </form>
        </>
      )}
      {error && <p role="alert" className="text-xs text-bid-red">{error}</p>}
    </div>
  );
}
