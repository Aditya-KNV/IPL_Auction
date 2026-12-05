import { isOverseasPlayer } from './playerDisplay';

export const MAX_OVERSEAS_XI = 4; // same as the server

const KEY = { xi: 'xi', sub: 'subs' };

export const countOverseas = (ids, players) => ids.filter((id) => isOverseasPlayer(players[id])).length;

// Moves one player to 'xi', 'sub' or 'squad' (out of both). `index` is the place
// dropped on. Dropping on a player in a full list swaps them: the one displaced
// takes the dragged player's old place. Returns { lineup } or { error }.
export const movePlayer = ({ xi, subs }, playerId, to, index, { players, need }) => {
  const lineup = { xi: [...xi], subs: [...subs] };
  const from = ['xi', 'sub'].find((zone) => lineup[KEY[zone]].includes(playerId)) ?? 'squad';
  const fromIndex = from === 'squad' ? -1 : lineup[KEY[from]].indexOf(playerId);

  if (from !== 'squad') lineup[KEY[from]].splice(fromIndex, 1);
  if (to === 'squad') return { lineup };

  const list = lineup[KEY[to]];
  const at = index == null || index < 0 ? list.length : index;

  if (from !== to && list.length >= need[to]) {
    if (at >= list.length) return { error: to === 'xi' ? 'The 11 is full. Drop onto a player to swap.' : 'The subs are full. Drop onto a player to swap.' };
    const [displaced] = list.splice(at, 1, playerId);
    if (from !== 'squad') lineup[KEY[from]].splice(fromIndex, 0, displaced);
  } else {
    list.splice(at, 0, playerId);
  }

  const overseas = countOverseas(lineup.xi, players);
  if (overseas > MAX_OVERSEAS_XI && overseas > countOverseas(xi, players)) {
    return { error: `The playing 11 can have at most ${MAX_OVERSEAS_XI} overseas players.` };
  }
  return { lineup };
};
