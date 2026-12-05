import React, { useEffect } from 'react';
import { useRatingsHidden } from '../../hooks/useRatingsHidden';
import { getDisplayStatus, hasBattingStats, hasBowlingStats } from '../../utils/playerDisplay';
import { textOn, calm } from '../../utils/teamColors';

const BLUE = '#41608F';
const RED = '#96504A';
const AMBER = '#C7A064';
const GREEN = '#43705F';
const EMPTY = 'rgb(var(--fg) / 0.12)';

// A rating out of 10 as ten slanted cells, with half cells for .5.
const Cells = ({ value, color }) => (
  <div aria-hidden="true" className="rating-fill grid grid-cols-10 gap-[3px]">
    {Array.from({ length: 10 }, (_, i) => (
      <span key={i} className="h-3 -skew-x-[14deg]"
        style={{ background: value >= i + 1 ? color : value > i ? `linear-gradient(90deg, ${color} 50%, ${EMPTY} 50%)` : EMPTY }} />
    ))}
  </div>
);

function RatingGroup({ title, color, on = '#fff', average, rows }) {
  const score = average ? (rows.reduce((sum, row) => sum + Number(row[1]), 0) / rows.length).toFixed(1) : '';
  return (
    <section className="flex min-w-0 flex-col border-2 border-white bg-surface">
      <div className="flex items-center justify-between gap-2 border-b-2 border-white px-4 py-1.5"
        style={{ background: color, color: on }}>
        <h3 className="text-base font-black">{title}</h3>
        <span className="text-2xl font-black leading-tight tabular-nums">{score}</span>
      </div>
      <div className="flex flex-1 flex-col justify-around gap-3 px-4 py-3">
        {rows.map(([label, value, rowColor]) => (
          <div key={label}>
            <div className="mb-1.5 flex justify-between gap-2 text-sm text-white">
              <span>{label}</span><b className="tabular-nums">{value}</b>
            </div>
            <Cells value={Number(value)} color={rowColor || color} />
          </div>
        ))}
      </div>
    </section>
  );
}

const Figure = ({ label, value, gold }) => (
  <div className="min-w-0 flex-1 border-l px-5 py-2.5 first:border-l-0" style={{ borderColor: '#555' }}>
    <p className="text-xs">{label}</p>
    <p className="text-3xl font-black leading-tight tabular-nums" style={gold ? { color: '#E3C07C' } : undefined}>{value}</p>
  </div>
);

// The stats that matter when judging a player. Used by the rating card and the
// auction side panel; "card" lays the groups out two across.
export function PlayerStatsDetails({ player, card = false }) {
  const hidden = useRatingsHidden();
  const batting = hasBattingStats(player.role);
  const bowling = hasBowlingStats(player.role);

  return (
    <>
      <div className="player-price flex" style={{ background: '#33332F', color: '#F2F0EB' }}>
        <Figure label="Base price" value={`₹${player.basePrice} Cr`} gold />
        {player.soldPrice ? <Figure label="Sold for" value={`₹${player.soldPrice} Cr`} gold /> : null}
        {!hidden && bowling && <Figure label="Overs" value={player.tactical?.overs ?? 0} />}
        {!hidden && <Figure label="Captaincy" value={player.tactical?.captaincy ?? 0} />}
      </div>

      {!hidden && (
        <div className={`grid gap-4 p-4 ${card ? 'sm:grid-cols-2' : ''}`}>
          {batting && (
            <RatingGroup title="Batting" color={BLUE} average rows={[
              ['Top order', player.batting?.phases?.powerplay?.rating ?? 0],
              ['Middle order', player.batting?.phases?.middle?.rating ?? 0],
              ['Lower order', player.batting?.phases?.death?.rating ?? 0],
            ]} />
          )}
          {bowling && (
            <RatingGroup title="Bowling" color={RED} average rows={[
              ['Powerplay', player.bowling?.phases?.powerplay ?? 0],
              ['Middle overs', player.bowling?.phases?.middle ?? 0],
              ['Death overs', player.bowling?.phases?.death ?? 0],
            ]} />
          )}
          <RatingGroup title="Impact" color={AMBER} on="#1F1F1C" average rows={[
            ['Match winner', player.role_impact?.match_winner ?? 0],
            ['Clutch', player.role_impact?.clutch ?? 0],
            ['Consistency', player.role_impact?.consistency ?? 0],
          ]} />
          <RatingGroup title="Fitness and tactics" color={GREEN} rows={[
            ['Stamina', player.fitness?.stamina ?? 0],
            ['Injury risk (lower is better)', player.fitness?.injury_risk ?? 5, RED],
            ['Flexibility', player.tactical?.flexibility ?? 0],
          ]} />
        </div>
      )}
    </>
  );
}

// The player rating card.
export default function PlayerStatsModal({ player, onClose }) {
  const hidden = useRatingsHidden();
  const team = calm(player.team?.color || '#0A4FB3');
  const ink = textOn(team);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const details = [
    player.nationality,
    !hidden && player.age ? `${player.age} yrs` : '',
    !hidden ? (player.batting_style === 'left-handed' ? 'Left-handed' : 'Right-handed') : '',
    !hidden ? player.bowling_style : '',
    player.auctionSetName,
  ].filter(Boolean).join(' · ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={player.name} data-testid="player-card"
        className="custom-scrollbar max-h-[94vh] w-full max-w-[780px] overflow-y-auto border-2 border-white bg-obsidian"
        onClick={(e) => e.stopPropagation()}>
        <header className="flex items-start justify-between gap-4 border-b-2 border-white px-5 py-4 sm:px-7"
          style={{ background: team, color: ink }}>
          <div className="min-w-0">
            <div className="mb-2 flex flex-wrap gap-2 text-xs font-extrabold">
              <span className="px-2.5 py-1" style={{ background: '#E9E7E1', color: '#2C2C28' }}>{player.role}</span>
              <span className="border-2 border-current px-2.5 py-0.5 capitalize">{getDisplayStatus(player)}</span>
              {player.team && (
                <span className="border-2 border-current px-2.5 py-0.5">{player.team.shortName ?? player.team.name}</span>
              )}
            </div>
            <h2 className="auth-slam font-bebas break-words text-[clamp(40px,9vw,76px)] uppercase leading-[0.95]">
              {player.name}
            </h2>
            <p className="mt-1.5 text-sm">{details}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"
            className="flex h-11 w-11 flex-none items-center justify-center border-2 border-current">
            <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true">
              <path d="M3 3L15 15M15 3L3 15" stroke="currentColor" strokeWidth="2.5" />
            </svg>
          </button>
        </header>

        <PlayerStatsDetails player={player} card />
      </div>
    </div>
  );
}
