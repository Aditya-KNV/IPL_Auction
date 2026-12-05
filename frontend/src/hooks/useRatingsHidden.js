import { useRoom } from '../context/RoomContext';

// True until the host turns "show ratings" on in Settings. The server also
// leaves the stats out of its answers while this is so.
export const useRatingsHidden = () => !useRoom()?.room?.showRatings;
