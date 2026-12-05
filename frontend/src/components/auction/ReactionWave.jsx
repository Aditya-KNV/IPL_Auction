import React, { useState } from 'react';
import { TeamLogo } from '../common/Logos';
import { EMOJIS, stickerUrl } from '../../utils/stickers';

const COPIES = 5; // bubbles that rise with each sticker or emoji

// A steady spread from 0 to 1, so a wave looks scattered but never jumps about
// when the screen re-renders.
const spread = (seed, i, salt) => {
  const x = Math.sin(seed * 12.9898 + i * 78.233 + salt * 37.719) * 43758.5453;
  return x - Math.floor(x);
};
const seedOf = (id) => [...String(id)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) % 9973, 7);

// On a wide screen a big sticker takes the clear space between the bid amount
// and the paddle (or the edge of the block before anyone has bid).
const stageSpot = () => {
  const figure = document.querySelector('[data-testid=bid-figure]');
  const block = figure?.closest('[data-testid=current-bid]')?.parentElement;
  if (!block || window.innerWidth < 1024) return null;
  const price = figure.getBoundingClientRect();
  const edge = block.getBoundingClientRect();
  const paddle = document.querySelector('[data-testid=bid-paddle]')?.getBoundingClientRect();
  const from = price.right + 12;
  const to = (paddle ? paddle.left : edge.right) - 12;
  const width = Math.min(220, to - from);
  if (width < 120) return null;
  return { from, spare: to - from - width, width, bottom: window.innerHeight - edge.bottom + 16 };
};

// One big sticker with the sender's tag on it. Its place is chosen once, as it appears.
function BigSticker({ message, seed, tag }) {
  const [spot] = useState(stageSpot);
  const place = spot
    ? { position: 'fixed', left: spot.from + spread(seed, 0, 7) * spot.spare, bottom: spot.bottom, width: spot.width, '--drift': '-9vh' }
    : { left: `${1 + spread(seed, 0, 7) * 5}%` };
  return (
    <figure data-testid="big-sticker" style={place}
      className="reaction-lead absolute bottom-0 w-[150px] border-2 border-white bg-surface lg:w-[210px]">
      <img src={stickerUrl(message.team.shortName, message.sticker)} alt={`Sticker from ${message.team.name}`}
        className="block aspect-square w-full object-cover object-[50%_25%]" />
      <figcaption className="flex items-center gap-1.5 border-t-2 border-white px-2 py-1">{tag}</figcaption>
    </figure>
  );
}

// Live reactions: each message floats up from the bottom and fades away.
// Nothing here can be clicked, so bidding is never blocked.
export default function ReactionWave({ reactions, see }) {
  // Stickers have their own switch; emoji and plain comments share the other.
  const shown = reactions.filter((m) => (m.sticker !== null ? see.stickers : see.reactions));
  return (
    <div aria-live="polite"
      className="pointer-events-none fixed bottom-[136px] left-0 z-30 h-0 w-full lg:bottom-6 lg:w-[34%]">
      {shown.map((message) => {
        const seed = seedOf(message.id);
        const sticker = message.sticker !== null;
        // Who sent it, with their comment.
        const tag = (
          <>
            <TeamLogo shortName={message.team.shortName} className="h-6 w-6 flex-shrink-0" />
            <span className="min-w-0 break-words text-sm font-bold leading-snug text-white">
              {message.text || message.team.shortName}
            </span>
          </>
        );
        return (
          <div key={message.id} data-testid="chat-message" className="contents">
            {!sticker && message.emoji !== null && Array.from({ length: COPIES }, (_, i) => (
              <span key={i} className="reaction-rise absolute bottom-0"
                style={{
                  left: `${2 + (i + spread(seed, i, 2) * 0.6) * (76 / COPIES)}%`,
                  animationDelay: `${spread(seed, i, 3) * 0.9}s`,
                  animationDuration: `${2.4 + spread(seed, i, 4) * 1.6}s`,
                  '--lift': `${-(30 + spread(seed, i, 5) * 34)}vh`,
                }}>
                <span className="reaction-sway block leading-none"
                  style={{ animationDelay: `${-spread(seed, i, 6) * 2}s`, fontSize: (62 + spread(seed, i, 1) * 34) * 0.85 }}>
                  {EMOJIS[message.emoji]}
                </span>
              </span>
            ))}
            {sticker ? (
              <BigSticker message={message} seed={seed} tag={tag} />
            ) : (
              <div className="reaction-lead absolute bottom-0 flex w-max max-w-[80%] items-center gap-1.5 border-2 border-white bg-surface px-2 py-1"
                style={{ left: `${4 + spread(seed, 0, 7) * 18}%` }}>
                {tag}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
