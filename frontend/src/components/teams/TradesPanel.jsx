import React, { useState, useEffect } from 'react';
import { useRoom } from '../../context/RoomContext';
import { useAuth } from '../../context/AuthContext';
import api from '../../services/api';
import ConfirmDialog from '../common/ConfirmDialog';
import { formatCroreAmount, normalizeCroreAmount } from '../../utils/currency';
import { isOverseasPlayer } from '../../utils/playerDisplay';

const ROLE_SHORT = { Batsman: 'BAT', Bowler: 'BWL', 'All-Rounder': 'AR', 'Wicket-Keeper': 'WK' };
const STATUS_STYLE = {
  pending:   'text-gold-bright',
  accepted:  'text-neon',
  rejected:  'text-bid-red',
  cancelled: 'text-white/30',
};

// Same limit as the server (backend/src/utils/teamRules.js).
const overseasCap = (maxPlayers) => (maxPlayers <= 18 ? 6 : 8);

const price = (player) => (player.soldPrice != null
  ? `₹${formatCroreAmount(normalizeCroreAmount(player.soldPrice))} Cr`
  : '');

const money = (cr) => `₹${formatCroreAmount(normalizeCroreAmount(Math.abs(cr)))} Cr`;

// "MI pays CSK ₹2 Cr", from the offer's signed amount (> 0 the offering team pays).
const cashLine = (trade) => {
  if (!trade.cash) return null;
  const [payer, receiver] = trade.cash > 0 ? [trade.fromTeam, trade.toTeam] : [trade.toTeam, trade.fromTeam];
  return `${payer?.shortName} pays ${receiver?.shortName} ${money(trade.cash)}`;
};

const Heading = ({ children }) => (
  <p className="section-title mb-2">{children}</p>
);

const PlayerName = ({ player }) => (
  <>
    <span className="truncate font-semibold text-white">{player.name}</span>
    {isOverseasPlayer(player) && <span className="flex-shrink-0 text-xs text-sky-400" title="Overseas">✈</span>}
    <span className="flex-shrink-0 border border-white/[0.2] px-1.5 text-[13px] font-bold text-white/60">
      {ROLE_SHORT[player.role] ?? player.role}
    </span>
  </>
);

// A squad with checkboxes for choosing the players to exchange.
const Picker = ({ title, players, chosen, onToggle }) => (
  <div className="min-w-0 border border-white/[0.14] bg-surface-2/40">
    <p className="border-b border-white/[0.06] px-3 py-2 text-base font-bold text-white/70">
      {title} <span className="text-neon">({chosen.length})</span>
    </p>
    <div className="max-h-96 overflow-y-auto custom-scrollbar p-1">
      {players.length === 0 && <p className="px-2 py-3 text-base text-white/60">No players.</p>}
      {players.map((player) => (
        <label key={player._id}
          className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-lg hover:bg-white/[0.04]">
          <input type="checkbox" className="h-4 w-4 flex-shrink-0 accent-current text-neon"
            checked={chosen.includes(player._id)} onChange={() => onToggle(player._id)} />
          <PlayerName player={player} />
          <span className="ml-auto flex-shrink-0 text-base tabular-nums text-white/60">{price(player)}</span>
        </label>
      ))}
    </div>
  </div>
);

const Side = ({ team, players }) => (
  <div className="min-w-0">
    <p className="mb-1 truncate text-sm font-bold text-white/60">{team?.shortName} gives</p>
    <ul className="space-y-1">
      {players.length === 0 && <li className="text-base text-white/50">No players</li>}
      {players.map((player) => (
        <li key={player._id} className="flex items-center gap-1.5 text-lg">
          <PlayerName player={player} />
        </li>
      ))}
    </ul>
  </div>
);

const TradeCard = ({ trade, children }) => (
  <div className="panel p-3">
    <div className="mb-2 flex items-center justify-between gap-2">
      <p className="font-bebas truncate text-3xl text-white">
        {trade.fromTeam?.shortName} ⇄ {trade.toTeam?.shortName}
      </p>
      <span className={`text-base font-black uppercase tracking-wider ${STATUS_STYLE[trade.status]}`}>
        {trade.status}
      </span>
    </div>
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Side team={trade.fromTeam} players={trade.offered} />
      <Side team={trade.toTeam} players={trade.requested} />
    </div>
    {trade.cash ? (
      <p data-testid="trade-cash" className="mt-2 border-t border-white/[0.14] pt-2 text-lg font-bold text-gold-bright">
        + {cashLine(trade)}
      </p>
    ) : null}
    {children && <div className="mt-3 flex gap-2">{children}</div>}
  </div>
);

const Button = ({ primary, ...props }) => (
  <button type="button"
    className={`flex-1 rounded-lg px-3 py-2.5 text-base font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
      primary ? 'bg-neon text-black hover:brightness-110'
        : 'border border-white/[0.1] text-white/60 hover:text-white'
    }`}
    {...props} />
);

export default function TradesPanel({ trading, teams, myTeamId, onRankings }) {
  const { room, teamAssignments } = useRoom();
  const { user } = useAuth();
  const [otherId, setOtherId] = useState('');
  const [give, setGive] = useState([]);
  const [get, setGet] = useState([]);
  const [cashDir, setCashDir] = useState('none'); // 'none' | 'pay' | 'get'
  const [cashAmt, setCashAmt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(null); // { title, message, label, run }

  const amHost = user?.id != null && room?.hostUserId === String(user.id);
  const { open, closed, auctionEnded, tradingMode, trades, refresh } = trading;

  const owners = Object.fromEntries(
    Object.values(teamAssignments ?? {}).map((a) => [String(a.teamId), a.claimedBy]),
  );
  const mine = teams.find((t) => String(t._id) === String(myTeamId));
  const others = teams.filter((t) => String(t._id) !== String(myTeamId) && owners[String(t._id)]);
  const other = others.find((t) => String(t._id) === otherId);

  // Drop choices that are no longer in either squad, e.g. after another trade.
  useEffect(() => {
    const keep = (team) => (ids) => {
      const next = ids.filter((id) => team?.players?.some((p) => p._id === id));
      return next.length === ids.length ? ids : next;
    };
    setGive(keep(mine));
    setGet(keep(other));
  }, [mine, other]);

  const toggle = (setter) => (id) =>
    setter((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]));

  // How each squad would look after the exchange.
  const after = (team, out, incoming, source) => {
    const squad = [
      ...(team.players ?? []).filter((p) => !out.includes(p._id)),
      ...(source.players ?? []).filter((p) => incoming.includes(p._id)),
    ];
    const max = team.maxPlayers ?? 25;
    const overseas = squad.filter(isOverseasPlayer).length;
    return {
      name: team.shortName, size: squad.length, max, overseas, cap: overseasCap(max),
      valid: squad.length <= max && overseas <= overseasCap(max),
    };
  };
  const preview = mine && other ? [after(mine, give, get, other), after(other, get, give, mine)] : [];
  // Money: > 0 I pay the other team, < 0 they pay me.
  const amount = cashDir === 'none' ? 0 : Math.max(0, Number(cashAmt) || 0);
  const cash = cashDir === 'pay' ? amount : cashDir === 'get' ? -amount : 0;
  const payer = cash > 0 ? mine : cash < 0 ? other : null;
  const payerLeft = payer ? (payer.remainingPurse ?? payer.purse ?? 0) : null;
  // A purse is never left at zero and never goes above 140 Cr.
  const receiver = cash > 0 ? other : cash < 0 ? mine : null;
  const receiverLeft = receiver ? (receiver.remainingPurse ?? receiver.purse ?? 0) : 0;
  const cashOk = payer == null
    || (Math.abs(cash) <= payerLeft + 1e-9
      && payerLeft - Math.abs(cash) >= 0.1 - 1e-9
      && receiverLeft + Math.abs(cash) <= 140 + 1e-9);
  const hasPlayers = give.length > 0 || get.length > 0;
  const balanced = (give.length > 0 && get.length > 0) || cash !== 0; // a one-sided deal needs money
  const canSend = hasPlayers && balanced && cashOk && (cashDir === 'none' || amount > 0) && preview.every((p) => p.valid);

  const send = async (path, body) => {
    setBusy(true);
    setError('');
    try {
      await api.post(path, { roomCode: room?.code, ...body });
      return true;
    } catch (err) {
      setError(err.response?.data?.message ?? 'Something went wrong. Please try again.');
      return false;
    } finally {
      setBusy(false);
      refresh();
    }
  };

  const offer = async () => {
    if (await send('/trades', { toTeamId: otherId, offered: give, requested: get, cash })) {
      setGive([]);
      setGet([]);
      setCashDir('none');
      setCashAmt('');
    }
  };

  const pending = open ? trades.filter((t) => t.status === 'pending') : [];
  const received = pending.filter((t) => String(t.toTeam?._id) === String(myTeamId));
  const sent = pending.filter((t) => String(t.fromTeam?._id) === String(myTeamId));
  const history = trades.filter((t) => t.status !== 'pending');
  const names = (players) => players.map((p) => p.name).join(', ');

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 panel p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="section-title">
            {open ? 'Trading is open' : closed ? 'Trading is closed' : 'Trading has not started'}
          </p>
          <p className="mt-0.5 text-base text-white/60">
            {open && `Exchange players with other owners${tradingMode === 'during' ? ', even while the auction is running' : ''}. Purses and prices stay the same.${auctionEnded ? '' : ' The host closes trading after the auction ends.'}`}
            {closed && 'Squads are final. Go to the Rankings tab.'}
            {!open && !closed && (tradingMode === 'during' ? 'It opens when the auction starts.' : 'The host chose trading only after the auction ends.')}
          </p>
        </div>
        {closed && onRankings && (
          <button type="button" onClick={onRankings}
            className="h-10 flex-shrink-0 border-2 border-white bg-neon px-4 text-sm font-extrabold text-black hover:brightness-110">
            Go to Rankings
          </button>
        )}
        {open && auctionEnded && amHost && (
          <button type="button" disabled={busy}
            onClick={() => setConfirm({
              title: 'Close trading?',
              message: 'Offers still waiting are cancelled and no more trades can be made. Ratings can then be generated. This cannot be undone.',
              label: 'Close trading',
              run: () => send('/trades/close'),
            })}
            className="flex-shrink-0 rounded-lg border border-bid-red/30 px-4 py-2.5 text-base font-bold text-bid-red hover:border-bid-red/60 disabled:opacity-40">
            Close trading
          </button>
        )}
      </div>

      {(error || trading.error) && (
        <div role="alert" className="border-2 border-[#fff] bg-[#C4220F] p-3 text-sm font-bold text-[#fff]">
          {error || trading.error}
        </div>
      )}

      {open && !mine && (
        <p className="text-sm text-white/40">Pick a team in the Lobby tab to make or receive offers.</p>
      )}

      {received.length > 0 && (
        <div>
          <Heading>Offers for you</Heading>
          <div className="space-y-2">
            {received.map((trade) => (
              <TradeCard key={trade._id} trade={trade}>
                <Button primary disabled={busy}
                  onClick={() => setConfirm({
                    title: 'Accept this trade?',
                    message: `You give ${trade.requested.length ? names(trade.requested) : 'no players'} and get ${trade.offered.length ? names(trade.offered) : 'no players'}.${trade.cash ? ` ${cashLine(trade)}.` : ''}`,
                    label: 'Accept',
                    run: () => send(`/trades/${trade._id}/accept`),
                  })}>
                  Accept
                </Button>
                <Button disabled={busy} onClick={() => send(`/trades/${trade._id}/reject`)}>Reject</Button>
              </TradeCard>
            ))}
          </div>
        </div>
      )}

      {open && mine && (
        <div>
          <Heading>New offer</Heading>
          <div className="space-y-3 panel p-3">
            {others.length === 0 ? (
              <p className="text-sm text-white/40">No other team has an owner yet.</p>
            ) : (
              <select value={otherId} aria-label="Team to trade with"
                onChange={(e) => { setOtherId(e.target.value); setGet([]); setError(''); }}
                className="w-full rounded-lg border border-white/[0.1] bg-surface-2 px-3 py-3 text-lg text-white">
                <option value="">Choose a team…</option>
                {others.map((t) => (
                  <option key={t._id} value={t._id}>{t.name} — {owners[String(t._id)]}</option>
                ))}
              </select>
            )}

            {other && (
              <>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Picker title="You give" players={mine.players ?? []} chosen={give} onToggle={toggle(setGive)} />
                  <Picker title="You get" players={other.players ?? []} chosen={get} onToggle={toggle(setGet)} />
                </div>
                <div className="border border-white/[0.14] bg-surface-2/40 p-3" data-testid="trade-money">
                  <p className="mb-2 text-base font-bold text-white/70">Money (optional)</p>
                  <div className="flex flex-wrap items-center gap-2">
                    {[['none', 'No money'], ['pay', 'I pay them'], ['get', 'They pay me']].map(([key, label]) => (
                      <button key={key} type="button" aria-pressed={cashDir === key} onClick={() => setCashDir(key)}
                        className={`border-2 border-white px-3 py-2 text-sm font-extrabold ${cashDir === key ? 'bg-neon text-black' : 'bg-surface text-white hover:bg-white/[0.08]'}`}>
                        {label}
                      </button>
                    ))}
                    {cashDir !== 'none' && (
                      <label className="flex items-center gap-1 border-2 border-white px-3 py-1.5">
                        <span className="text-white/70">₹</span>
                        <input type="number" min="0" step="0.25" inputMode="decimal" value={cashAmt} aria-label="Amount in crore"
                          onChange={(e) => setCashAmt(e.target.value)}
                          className="w-20 bg-transparent text-lg text-white outline-none tabular-nums" />
                        <span className="text-white/70">Cr</span>
                      </label>
                    )}
                  </div>
                  {payer && (
                    <p className={`mt-2 text-base ${cashOk ? 'text-white/60' : 'font-bold text-bid-red'}`}>
                      {payer === mine ? 'You have' : `${payer.shortName} has`} {money(payerLeft)} left
                      {cashOk ? '' : ' — a purse must keep at least ₹0.1 Cr and stay within ₹140 Cr'}
                    </p>
                  )}
                  {!balanced && hasPlayers && <p className="mt-2 text-base text-white/60">With players on one side only, add money going the other way.</p>}
                </div>
                <div className="space-y-0.5 text-base">
                  {preview.map((p) => (
                    <p key={p.name} className={p.valid ? 'text-white/40' : 'font-bold text-bid-red'}>
                      {p.name} after the trade: {p.size}/{p.max} players, {p.overseas}/{p.cap} overseas
                    </p>
                  ))}
                </div>
                <div className="flex">
                  <Button primary disabled={busy || !canSend} onClick={offer}>Send offer</Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {sent.length > 0 && (
        <div>
          <Heading>Waiting for an answer</Heading>
          <div className="space-y-2">
            {sent.map((trade) => (
              <TradeCard key={trade._id} trade={trade}>
                <Button disabled={busy} onClick={() => send(`/trades/${trade._id}/cancel`)}>Cancel offer</Button>
              </TradeCard>
            ))}
          </div>
        </div>
      )}

      {history.length > 0 && (
        <div>
          <Heading>History</Heading>
          <div className="space-y-2">
            {history.map((trade) => <TradeCard key={trade._id} trade={trade} />)}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={!!confirm}
        title={confirm?.title}
        message={confirm?.message}
        confirmLabel={confirm?.label}
        onConfirm={() => { confirm.run(); setConfirm(null); }}
        onCancel={() => setConfirm(null)}
      />
    </div>
  );
}
