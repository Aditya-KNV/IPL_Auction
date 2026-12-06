import React, { useState, useEffect, useMemo, memo } from 'react';
import { useAuction }  from '../../hooks/useAuction';
import { useMyTeam }   from '../../hooks/useMyTeam';
import { useRoomChat } from '../../hooks/useRoomChat';
import { useReactionPrefs } from '../../hooks/useReactionPrefs';
import { useMediaQuery } from '../../hooks/useMediaQuery';
import { useAuth }     from '../../context/AuthContext';
import { useRoom }     from '../../context/RoomContext';
import { useRatingsHidden }    from '../../hooks/useRatingsHidden';
import { formatCroreAmount } from '../../utils/currency';
import { participatingTeams } from '../../utils/participatingTeams';
import { isOverseasPlayer } from '../../utils/playerDisplay';
import { setAudioMuted, isAudioMuted } from '../../utils/auctionAudio';

import { PlayerStatsDetails as PlayerStatsDetailsRaw } from '../players/PlayerStatsModal';
import BidPanel          from './BidPanel';
import BidFeedRaw        from './BidFeed';
import AuctionHistoryRaw from './AuctionHistory';
import PriceBlock        from './PriceBlock';
import PurseListRaw     from './PurseList';
import RoomChat          from './RoomChat';
import MySquadRaw       from './MySquad';
import ReactionWave      from './ReactionWave';
import SaleOverlay       from './SaleOverlay';
import AuctionControls   from './AuctionControls';
import AcceleratedModal  from './AcceleratedModal';
import SoldTicker        from './SoldTicker';
import Gavel             from './Gavel';

const getBidderTeamId = (b) => b?.id || b?._id || null;

const STATUS_STYLE = {
  active:    'bg-neon text-black border-white',
  paused:    'bg-gold-bright/10 text-gold-bright border-gold-bright',
  waiting:   'text-white/60 border-white',
  completed: 'text-white border-white',
};

// ── Spinner ──────────────────────────────────────────────────────────────────
const Spinner = () => (
  <div className="min-h-screen flex items-center justify-center bg-obsidian">
    <div className="flex flex-col items-center gap-3">
      <svg className="animate-spin h-8 w-8 text-neon" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
        <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
      </svg>
      <p className="text-white/60 text-sm">Loading auction…</p>
    </div>
  </div>
);

const EmptyStage = ({ status, roundDone, onNext, nextLabel }) => (
  <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-3 px-6 text-center">
    <Gavel className="h-20 w-20 text-gold-bright" />
    <p className="font-wide text-lg font-extrabold text-white">
      {status === 'completed' ? 'Auction complete'
        : roundDone ? 'The accelerated round is over'
        : 'Waiting for the next player…'}
    </p>
    {status === 'completed' && <p className="text-sm text-white/60">Every player has been processed.</p>}
    {status === 'completed' && onNext && (
      <button type="button" onClick={onNext} data-testid="go-trading"
        className="mt-1 h-12 border-2 border-white bg-neon px-6 text-base font-extrabold text-black">
        {nextLabel}
      </button>
    )}
    {roundDone && (
      <p className="max-w-sm text-base text-white/70">
        {roundDone.remaining} player{roundDone.remaining === 1 ? ' is' : 's are'} still left. The host can start another
        accelerated round or end the auction.
      </p>
    )}
  </div>
);

const Heading = ({ children }) => <h2 className="mb-1.5 text-[17px] font-bold text-white">{children}</h2>;

// The clock re-renders the board every second; these parts do not depend on it,
// so they only redraw when their own data changes.
const PlayerStatsDetails = memo(PlayerStatsDetailsRaw);
const BidFeed = memo(BidFeedRaw);
const AuctionHistory = memo(AuctionHistoryRaw);
const PurseList = memo(PurseListRaw);
const MySquad = memo(MySquadRaw);

// ── Main AuctionBoard ────────────────────────────────────────────────────────
export default function AuctionBoard({ onTrading, tradingClosed }) {
  const [mobileView,   setMobileView]   = useState('purses');
  const [showHistory,  setShowHistory]  = useState(false);
  const [rightView,    setRightView]    = useState('purses'); // right column: purses, my squad or the player's stats
  const [muted,        setMuted]        = useState(isAudioMuted());
  const [soldHistory,  setSoldHistory]  = useState([]);

  const { user }            = useAuth();
  const { room, teamAssignments } = useRoom();
  const hidden = useRatingsHidden();
  useEffect(() => { if (hidden) setMobileView((v) => (v === 'stats' ? 'purses' : v)); }, [hidden]);
  const wide = useMediaQuery('(min-width: 1024px)');
  const chat = useRoomChat();
  const [see, toggleSee] = useReactionPrefs();
  const amHost = user?.id != null && room?.hostUserId === String(user.id);
  const myTeamAssignment = user ? teamAssignments?.[user.id] : null;

  const {
    session, currentPlayer, currentBid, minNextBid,
    highestBidder, withdrawnTeams, timeLeft, timerTotal,
    bidHistory, bidError, soldFlash, unsoldFlash,
    loading: auctionLoading, placeBid, withdraw, refetch,
    accelerated, initAcceleratedMode, submitAcceleratedPicks,
    beginAcceleratedAuction, cancelAcceleratedMode, roundDone,
  } = useAuction();

  const { allTeams, loading: teamLoading } = useMyTeam();
  const teams = useMemo(() => participatingTeams(allTeams, teamAssignments), [allTeams, teamAssignments]);
  const mySquadTeam = useMemo(
    () => allTeams.find((t) => String(t._id) === String(myTeamAssignment?.teamId)),
    [allTeams, myTeamAssignment?.teamId],
  );

  // Accumulate sold history for the ticker
  useEffect(() => {
    if (soldFlash) setSoldHistory(prev => [soldFlash, ...prev].slice(0, 30));
  }, [soldFlash]);

  const toggleMute = () => { const n = !muted; setMuted(n); setAudioMuted(n); };

  if (auctionLoading || teamLoading) return <Spinner />;

  const isActive    = session?.status === 'active';
  const statusKey   = session?.status ?? 'waiting';
  const soldCount   = session?.soldPlayers?.length ?? 0;
  const unsoldCount = session?.unsoldPlayers?.length ?? 0;
  const leaderId    = getBidderTeamId(highestBidder);
  const amLeading   = !!(myTeamAssignment && highestBidder &&
    String(leaderId) === String(myTeamAssignment.teamId));
  const playerStats = currentPlayer && (
    <PlayerStatsDetails key={currentPlayer._id} player={currentPlayer} />
  );
  const mySquad = <MySquad team={mySquadTeam} />;
  const purses = <PurseList teams={teams} myTeamId={myTeamAssignment?.teamId} leaderId={leaderId} />;
  const roomChat = <RoomChat chat={chat} myTeam={myTeamAssignment} see={see} onToggle={toggleSee} />;

  const lotHeader = currentPlayer && (
    <div className="px-4 pb-3 pt-3 lg:px-7 lg:pb-4 lg:pt-5">
      <div className="flex justify-between gap-3 border-b border-white pb-2 text-sm text-white lg:text-base">
        <span className="truncate font-bold">{currentPlayer.auctionSetName || 'Up for auction'}</span>
        <span className="flex-shrink-0">Base ₹{formatCroreAmount(currentPlayer.basePrice)} Cr</span>
      </div>
      <h1 className="font-bebas mt-2 break-words text-[42px] uppercase leading-[0.92] text-white lg:text-[clamp(44px,min(4.8vw,11vh),96px)]">
        {currentPlayer.name}
      </h1>
      <p className="mt-1 text-sm text-white/60 lg:text-lg">
        {[
          currentPlayer.role,
          currentPlayer.nationality && `${currentPlayer.nationality}${isOverseasPlayer(currentPlayer) ? ' (overseas)' : ''}`,
          !hidden && currentPlayer.age && `${currentPlayer.age} yrs`,
          !hidden && currentPlayer.batting_style && (currentPlayer.batting_style === 'left-handed' ? 'Left-handed' : 'Right-handed'),
          !hidden && currentPlayer.bowling_style,
        ].filter(Boolean).join(' · ')}
      </p>
    </div>
  );

  const price = (
    <PriceBlock currentBid={currentBid} highestBidder={highestBidder} amLeading={amLeading}
      timeLeft={timeLeft} timerTotal={timerTotal} active={isActive} />
  );

  const bidProps = {
    currentBid, minNextBid, highestBidder, withdrawnTeams, currentPlayer, bidError,
    onBid: placeBid, onWithdraw: withdraw,
  };
  const bidDock = currentPlayer && (
    <div className="flex flex-shrink-0 items-stretch border-b-2 border-white">
      <BidPanel mode="bid" {...bidProps} />
      <BidPanel mode="withdraw" {...bidProps} />
    </div>
  );

  const sale = <SaleOverlay sold={soldFlash} unsold={unsoldFlash} />;
  const statsToggle = !hidden && !!currentPlayer;
  const stage = <EmptyStage status={session?.status} roundDone={roundDone}
    onNext={onTrading} nextLabel={tradingClosed ? 'Go to rankings' : 'Go to trading'} />;
  const rightTabs = [['purses', 'Purses'], ['squad', 'My squad'], ...(statsToggle ? [['stats', 'Player stats']] : [])];
  const showRight = rightTabs.some(([key]) => key === rightView) ? rightView : 'purses';

  return (
    <>
      {accelerated && (
        <AcceleratedModal
          players={accelerated.players}
          maxPicks={accelerated.maxPicks ?? 7}
          expectedTeamIds={accelerated.expectedTeamIds}
          submittedTeamIds={accelerated.submittedTeamIds}
          allSubmitted={accelerated.allSubmitted}
          myTeamId={myTeamAssignment?.teamId ?? null}
          isHost={amHost}
          allTeams={allTeams}
          onSubmit={submitAcceleratedPicks}
          onBegin={beginAcceleratedAuction}
          onCancel={cancelAcceleratedMode}
        />
      )}

      <div className="auction-shell flex h-full flex-col overflow-hidden bg-obsidian">

        {/* ── Status strip ── */}
        <div className="z-30 flex flex-shrink-0 flex-wrap items-center justify-between gap-2 border-b-2 border-white
                        bg-obsidian px-3 py-1.5 lg:h-[56px] lg:flex-nowrap lg:px-8 lg:py-0">
          <div className="flex items-center gap-3">
            <span className="text-xs font-semibold text-white/60 lg:text-sm">
              {soldCount} sold · {unsoldCount} unsold
            </span>
            <button onClick={toggleMute} title={muted ? 'Unmute' : 'Mute'}
              className="flex h-9 w-9 items-center justify-center border border-white text-white transition hover:bg-surface-3">
              {muted
                ? <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707A1 1 0 0112 5v14a1 1 0 01-1.707.707L5.586 15zM17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2" /></svg>
                : <svg className="w-[18px] h-[18px]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.536 8.464a5 5 0 010 7.072M12 6v12m-6.586-3H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.414l4.293-4.293A1 1 0 0112 5v14a1 1 0 01-1.293.95L5.414 15z" /></svg>
              }
            </button>
          </div>
          {myTeamAssignment && (
            <span className="hidden text-sm text-white/60 xl:inline">You are {myTeamAssignment.name}</span>
          )}
          <span data-testid="trading-chip" title="Set by the host before the auction" className="hidden border border-white px-2 py-0.5 text-xs font-bold text-white/80 md:inline">
            {room?.tradingMode === 'during' ? 'Trades open during the auction' : 'Trades after the auction ends'}
          </span>
          <div className="contents lg:flex lg:items-center lg:gap-3">
            {amHost && (
              <AuctionControls session={session} onRefetch={refetch} onAccelerated={initAcceleratedMode} picking={!!accelerated} />
            )}
            <span className={`${amHost ? 'hidden sm:inline-block' : ''} border px-3 py-1 text-[13px] font-black uppercase tracking-wider
                              ${STATUS_STYLE[statusKey] ?? STATUS_STYLE.waiting}`}>
              {isActive ? 'Live' : statusKey}
            </span>
          </div>
        </div>

        {wide ? (
          <div className="auction-grid grid min-h-0 flex-1 grid-cols-[330px_minmax(0,1fr)_260px] grid-rows-[minmax(0,1fr)] xl:grid-cols-[430px_minmax(0,1fr)_310px]">
            {/* LEFT: bids, then chat */}
            <aside className="flex min-h-0 flex-col gap-3 border-r-2 border-white p-5">
              <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto">
                <div role="group" aria-label="Bid log or auction history" className="sticky top-0 z-[1] mb-2 grid grid-cols-2 border-2 border-white bg-obsidian">
                  {[[false, 'This lot'], [true, 'History']].map(([value, label]) => (
                    <button key={label} type="button" aria-pressed={showHistory === value} onClick={() => setShowHistory(value)}
                      className={`py-1.5 text-sm font-bold transition ${showHistory === value ? 'bg-neon text-black' : 'text-white/60'}`}>
                      {label}
                    </button>
                  ))}
                </div>
                {showHistory ? <AuctionHistory /> : <BidFeed bids={bidHistory} />}
              </div>
              <div className="flex-shrink-0">{roomChat}</div>
            </aside>

            {/* CENTRE: the lot */}
            <main className="auction-stage relative flex min-h-0 min-w-0 flex-col overflow-hidden">
              {currentPlayer ? (
                <>
                  {lotHeader}
                  <div className="min-h-0 flex-1">{price}</div>
                  {bidDock}
                </>
              ) : (
                stage
              )}
              {sale}
            </main>

            {/* RIGHT: purses and the player. With ratings on the stats are long,
                so the two take turns behind a toggle. */}
            <aside className="custom-scrollbar min-h-0 overflow-y-auto border-l-2 border-white">
              <div className="sticky top-0 z-[1] bg-obsidian px-5 pb-1 pt-5">
                <div role="group" aria-label="Purses, squad or player stats"
                  className={`grid border-2 border-white ${rightTabs.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {rightTabs.map(([key, label]) => (
                    <button key={key} type="button" aria-pressed={showRight === key} onClick={() => setRightView(key)}
                      className={`px-1 py-1.5 text-sm font-bold transition ${showRight === key ? 'bg-neon text-black' : 'text-white/60'}`}>
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {showRight === 'purses' && (
                <div className="px-5 pt-2">
                  <Heading>Purse remaining, ₹ Cr</Heading>
                  {purses}
                </div>
              )}
              {showRight === 'squad' && <div className="px-5 pb-5 pt-2"><Heading>Your squad</Heading>{mySquad}</div>}
              {showRight === 'stats' && currentPlayer && <div className="mt-2">{playerStats}</div>}
              {showRight === 'purses' && currentPlayer && !statsToggle && (
                <div className="mt-4">
                  <div className="px-5"><Heading>Player</Heading></div>
                  {playerStats}
                </div>
              )}
            </aside>
          </div>
        ) : (
          <div className="auction-stage relative flex min-h-0 flex-1 flex-col">
            <div className="auction-stage-scroll min-h-0 flex-1 overflow-y-auto">
              {currentPlayer ? (
                <>
                  {lotHeader}
                  <div className="h-[150px] [&>div]:min-h-0">{price}</div>
                </>
              ) : (
                stage
              )}
              {/* Phones have no stickers or bid log: the screen is kept for bidding. */}
              <div className={`grid ${hidden ? 'grid-cols-4' : 'grid-cols-5'} border-y border-white`}>
                {[['lot', 'This lot'], ['history', 'History'], ['purses', 'Purses'], ['squad', 'My squad'], ...(hidden ? [] : [['stats', 'Stats']])].map(([key, label]) => (
                  <button key={key} onClick={() => setMobileView(key)} aria-pressed={mobileView === key}
                    className={`py-2.5 text-xs font-bold ${mobileView === key ? 'bg-neon text-black' : 'text-white/60'}`}>
                    {label}
                  </button>
                ))}
              </div>
              <div className={mobileView === 'stats' && !hidden ? '[&_.player-price]:hidden' : 'px-4 py-2'}>
                {mobileView === 'lot' && (currentPlayer ? <BidFeed bids={bidHistory} /> : <p className="py-3 text-sm text-white/60">No player is up for auction</p>)}
                {mobileView === 'history' && <AuctionHistory />}
                {mobileView === 'purses' && purses}
                {mobileView === 'squad' && mySquad}
                {mobileView === 'stats' && !hidden && (playerStats || <p className="px-4 py-3 text-sm text-white/50">No player up for auction</p>)}
              </div>
            </div>
            {bidDock}
            {sale}
          </div>
        )}

        <div className="hidden flex-shrink-0 lg:block">
          <SoldTicker soldHistory={soldHistory} />
        </div>
        {wide && <ReactionWave reactions={chat.reactions} see={see} />}
      </div>
    </>
  );
}
