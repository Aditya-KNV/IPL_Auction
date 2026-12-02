import { useRoom } from '../context/RoomContext';

// True in a room without ratings: players show no stats and the owners rank
// each other's teams.
export const useBlind = () => useRoom()?.room?.mode === 'blind';
