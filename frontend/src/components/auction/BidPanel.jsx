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
      ? <div className="flex items-center justify-center py-6 px-4">
          <p className="text-white/20 text-xs">Waiting for next player…</p>
        </div>
      : null;
  }

  if (!myTeamAssignment) {
    return mode === 'bid'
      ? <div className="text-center py-4">
          <p className="text-white/25 text-xs">Go to Lobby and pick a team to bid</p>
        </div>
      : null;
  }

  if (mode === 'withdraw') {
    return (
      <div className="max-w-xl mx-auto w-full px-3 py-2 lg:px-4 lg:py-3">
        <button type="button" onClick={handleWithdraw} disabled={!canWithdraw}
          className={`w-full rounded-xl border px-4 py-2.5 lg:py-3 text-sm font-semibold transition
            ${hasWithdrawn
              ? 'border-orange-400/30 bg-orange-400/[0.08] text-orange-300 cursor-default'
              : 'border-white/[0.08] bg-transparent text-white/40 hover:border-bid-red/35 hover:text-bid-red/80 disabled:opacity-30 disabled:cursor-not-allowed'
            }`}>
          {isLeading ? '🔒 Leading bid locked' : hasWithdrawn ? '✓ Withdrawn' : 'Withdraw'}
        </button>

        {withdrawnTeams.length > 0 && (
          <p className="text-[10px] text-white/25 text-center mt-2">
            Withdrawn: {withdrawnTeams.map(t => t.shortName || t.name).join(', ')}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 lg:gap-2.5 max-w-xl mx-auto w-full px-3 py-2 lg:px-4 lg:py-3">

      {bidError && (
        <div className="flex items-center gap-2 bg-bid-red/10 border border-bid-red/25
                        text-bid-red text-xs px-3 py-2 rounded-xl">
          <svg className="w-3.5 h-3.5 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
          </svg>
          {bidError}
        </div>
      )}

      {isLeading && (
        <div className="flex items-center justify-center gap-2 py-1.5 rounded-xl
                        bg-gradient-to-r from-neon/[0.04] via-neon/[0.12] to-neon/[0.04]
                        border border-neon/25 shadow-[0_0_20px_rgb(var(--neon)/.12)]">
          <span className="text-neon font-black text-xs tracking-widest neon-glow">★ YOU'RE LEADING</span>
        </div>
      )}

      <button type="button" onClick={() => handleBid(nextBid)} disabled={!canBid}
        className="flex w-full items-baseline justify-center gap-2 rounded-xl border border-transparent bg-gradient-to-b from-neon to-neon-dim py-3 lg:py-4 font-bold text-black shadow-[0_4px_16px_rgb(var(--neon)/.28),inset_0_1px_0_rgba(255,255,255,.35)] transition-all hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30">
        <span className="text-xs tracking-widest">{hasExistingBid ? 'BID' : 'BID BASE'}</span>
        <span className="font-bebas text-3xl leading-none tracking-wider">₹{formatCroreAmount(nextBid)}</span>
        <span className="text-xs">CR</span>
      </button>

      <p className="text-center text-[10px] text-white/25">
        {hasExistingBid
          ? `Step +${formatCroreAmount(getIncrement(currentBid))} Cr`
          : 'The first bid is the base price'}
      </p>
    </div>
  );
}
