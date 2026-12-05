import { useState } from 'react';

const KEY = 'saleroom-see';
const ALL = { reactions: true, stickers: true };

// What this person wants to see floating over the auction, kept on their device.
export const useReactionPrefs = () => {
  const [see, setSee] = useState(() => {
    try {
      return { ...ALL, ...JSON.parse(localStorage.getItem(KEY)) };
    } catch {
      return ALL;
    }
  });
  const toggle = (key) => setSee((current) => {
    const next = { ...current, [key]: !current[key] };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* not saved */ }
    return next;
  });
  return [see, toggle];
};
