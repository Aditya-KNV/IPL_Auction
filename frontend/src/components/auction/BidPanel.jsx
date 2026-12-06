import { useMemo, useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useRoom } from '../../context/RoomContext';
import { formatCroreAmount, normalizeCroreAmount } from '../../utils/currency';

// Same steps as the server (backend/src/utils/bidRules.js).
const getIncrement = (bidNow) => {
  const amount = normalizeCroreAmount(bidNow);
  if (amount < 1) return 0.1;
  return amount < 5 ? 0.2 : 0.25;
};
const getNextBid = (bidNow, hasExistingBid) =>
  normalizeCroreAmount(hasExistingBid ? bidNow + getIncrement(bidNow) : bidNow);
const getBidderTeamId = (bidder) => bidder?.id || bidder?._id || null;

// Shared derived state — used by both the "bid" and "withdraw" halves so they
// stay in sync (leading/withdrawn status) without either half depending on the other.
function useBidPanelState({ highestBidder, withdrawnTeams }) {
  const { user }            = useAuth();
  const { teamAssignments } = useRoom();

  const myTeamAssignment = user ? teamAssignments?.[user.id] : null;
  const myTeamId         = myTeamAssignment?.teamId ? String(myTeamAssignment.teamId) : null;
  const bidderTeamId     = getBidderTeamId(highestBidder) ? String(getBidderTeamId(highestBidder)) : null;
  const isLeading        = !!(myTeamId && bidderTeamId && myTeamId === bidderTeamId);
  const hasExistingBid   = !!highestBidder;

  const withdrawnTeamIds = useMemo(
    () => withdrawnTeams.map(t => String(t?._id || t?.id || t)),
    [withdrawnTeams]
  );
  const hasWithdrawn = !!(myTeamId && withdrawnTeamIds.includes(myTeamId));

  return { myTeamAssignment, isLeading, hasExistingBid, hasWithdrawn };
}

export default function BidPanel({
  mode = 'bid',
  currentBid, highestBidder,
  withdrawnTeams = [], currentPlayer, bidError, onBid, onWithdraw,
}) {
  const { myTeamAssignment, isLeading, hasExistingBid, hasWithdrawn } =
    useBidPanelState({ highestBidder, withdrawnTeams });

  const [bidding,     setBidding]     = useState(false);
  const [withdrawing, setWithdrawing] = useState(false);
  const bidTimeoutRef = useRef(null);

  useEffect(() => {
    setBidding(false);
    setWithdrawing(false);
    clearTimeout(bidTimeoutRef.current);
  }, [currentBid, bidError, withdrawnTeams]);

  useEffect(() => () => clearTimeout(bidTimeoutRef.current), []);

  const canBid      = !!currentPlayer && !!myTeamAssignment && !isLeading && !bidding && !hasWithdrawn;
  const canWithdraw = !!currentPlayer && !!myTeamAssignment && !isLeading && !hasWithdrawn && !withdrawing;
  const nextBid     = getNextBid(currentBid, hasExistingBid);

  const handleBid = (amount) => {
    if (!canBid) return;
    setBidding(true);
    clearTimeout(bidTimeoutRef.current);
    bidTimeoutRef.current = setTimeout(() => setBidding(false), 1500);
    onBid(amount);
  };

  const handleWithdraw = () => {
    if (!canWithdraw) return;
    setWithdrawing(true);
    onWithdraw();
  };

  if (!currentPlayer) {
    return mode === 'bid'
      ? <div className="flex flex-1 items-center justify-center py-6 px-4">
          <p className="text-white/50 text-xs">Waiting for next player…</p>
        </div>
      : null;
  }

  if (!myTeamAssignment) {
    return mode === 'bid'
      ? <div className="flex-1 text-center py-4">
          <p className="text-white/50 text-xs">Go to Lobby and pick a team to bid</p>
        </div>
      : null;
  }

  if (mode === 'withdraw') {
    return (
      <button type="button" onClick={handleWithdraw} disabled={!canWithdraw}
        title={withdrawnTeams.length ? `Withdrawn: ${withdrawnTeams.map((t) => t.shortName || t.name).join(', ')}` : undefined}
        className="w-28 flex-shrink-0 border-l-2 border-white bg-obsidian px-2 text-sm font-bold text-white
                   transition hover:text-bid-red disabled:cursor-not-allowed disabled:text-white/35 lg:w-40">
        {hasWithdrawn ? 'Withdrawn' : 'Withdraw'}
        {withdrawnTeams.length > 0 && (
          <span className="block truncate text-[12px] font-semibold text-white/50">
            Out: {withdrawnTeams.map((t) => t.shortName || t.name).join(', ')}
          </span>
        )}
      </button>
    );
  }

  const label = isLeading ? 'The bid is yours'
    : hasWithdrawn ? 'You withdrew'
    : `${hasExistingBid ? 'Bid' : 'Bid base'} ₹${formatCroreAmount(nextBid)} Cr`;

  return (
    <div className="min-w-0 flex-1">
      {bidError && <p role="alert" className="border-2 border-[#fff] bg-[#C4220F] px-3 py-2 text-sm font-extrabold text-[#fff]">{bidError}</p>}
      <button type="button" onClick={() => handleBid(nextBid)} disabled={!canBid}
        className="font-wide h-full min-h-[68px] w-full bg-neon px-3 text-xl font-extrabold text-black
                   transition hover:brightness-125 active:scale-[0.98]
                   disabled:cursor-not-allowed disabled:bg-surface-3 disabled:text-white/60 lg:min-h-[92px] lg:text-3xl">
        {label}
      </button>
    </div>
  );
}
