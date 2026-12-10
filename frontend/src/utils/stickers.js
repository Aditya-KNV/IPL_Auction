// Sticker numbers: 0-3 belong to the sender's team, the rest are common to all.
// Keep in step with backend/src/socket/chat.js.
export const TEAM_SLOTS = [0, 1, 2, 3];
export const COMMON_SLOTS = [4, 5, 6, 7, 8, 9, 10];

// Files in public/stickers: mi-1.jpg to mi-4.jpg, and common1.jpg to common7.jpg.
// Browsers keep these for a week, so bump STICKER_VERSION when a sticker is replaced.
const STICKER_VERSION = 2;
export const stickerUrl = (shortName, slot) => {
  const name = slot < TEAM_SLOTS.length
    ? `${String(shortName).toLowerCase()}-${slot + 1}`
    : `common${slot - TEAM_SLOTS.length + 1}`;
  return `${process.env.PUBLIC_URL || ''}/stickers/${name}.jpg?v=${STICKER_VERSION}`;
};

// Sent as the place in this list. Keep the length in step with the backend.
export const EMOJIS = ['👏', '🔥', '😂', '😮', '😢', '❤️', '💰', '😡'];
