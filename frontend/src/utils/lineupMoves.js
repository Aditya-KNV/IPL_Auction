import { isOverseasPlayer } from './playerDisplay';

export const MAX_OVERSEAS_PICKED = 4; // across the 11 and the subs; same as the server

const KEY = { xi: 'xi', sub: 'subs' };

export const countOverseas = (ids, players) => ids.filter((id) => id && isOverseasPlayer(players[id])).length;

// Puts a player exactly at `at`. Whoever is there moves towards the nearest free
// place, below first. The list must have a free place.
const insertAt = (list, at, playerId) => {
  let free = list.indexOf(null, at);
  if (free === -1) free = list.lastIndexOf(null, at);
  const step = free > at ? -1 : 1;
  for (let i = free; i !== at; i += step) list[i] = list[i + step];
  list[at] = playerId;
};

// Moves one player to 'xi', 'sub' or 'squad' (out of both). Both lists are fixed
// numbered places, null where empty. `index` is the place dropped on; without it
// the first free place is used. Returns { lineup } or { error }.
export const movePlayer = ({ xi, subs }, playerId, to, index, { players }) => {
  const lineup = { xi: [...xi], subs: [...subs] };
  const from = ['xi', 'sub'].find((zone) => lineup[KEY[zone]].includes(playerId)) ?? 'squad';
  const source = from === 'squad' ? null : lineup[KEY[from]];
  const fromIndex = source ? source.indexOf(playerId) : -1;
  const full = (to === 'xi' ? 'The 11 is full.' : 'The subs are full.') + ' Drop onto a player to swap.';

  if (to === 'squad') {
    if (source) source[fromIndex] = null;
    return { lineup };
  }

  const list = lineup[KEY[to]];
  const at = index == null ? list.indexOf(null) : index;
  if (index == null && at === -1) return from === to ? { lineup } : { error: full };

  if (from === to) {
    // Reorder: the player lands on `at`, and those in between shuffle along.
    if (list[at] === null) {
      list[fromIndex] = null;
      list[at] = playerId;
    } else {
      list.splice(fromIndex, 1);
      list.splice(at, 0, playerId);
    }
  } else {
    if (source) source[fromIndex] = null;
    if (list[at] === null) list[at] = playerId;
    else if (list.includes(null)) insertAt(list, at, playerId);
    else {
      // Full: swap. The one displaced takes the dragged player's old place.
      if (source) source[fromIndex] = list[at];
      list[at] = playerId;
    }
  }

  const overseas = countOverseas([...lineup.xi, ...lineup.subs], players);
  if (overseas > MAX_OVERSEAS_PICKED && overseas > countOverseas([...xi, ...subs], players)) {
    return { error: `The 11 and subs together can have at most ${MAX_OVERSEAS_PICKED} overseas players.` };
  }
  return { lineup };
};
