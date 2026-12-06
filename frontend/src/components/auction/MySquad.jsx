import React from 'react';
import { formatCroreAmount, normalizeCroreAmount } from '../../utils/currency';
import { isOverseasPlayer } from '../../utils/playerDisplay';

const ROLES = [['Wicket-Keeper', 'Keepers'], ['Batsman', 'Batters'], ['All-Rounder', 'All-rounders'], ['Bowler', 'Bowlers']];

// Everyone my team has bought so far, by role, with what they cost.
export default function MySquad({ team }) {
  if (!team) return <p className="text-base text-white/60">Pick a team in the Lobby to see your squad.</p>;
  const players = team.players ?? [];
  const overseas = players.filter(isOverseasPlayer).length;
  const spent = normalizeCroreAmount((team.purse ?? 140) - (team.remainingPurse ?? 0));

  return (
    <div data-testid="my-squad">
      <dl className="grid grid-cols-3 border-2 border-white text-center">
        {[['Players', `${players.length}/${team.maxPlayers ?? 25}`], ['Overseas', overseas], ['Spent', `₹${formatCroreAmount(spent)}`]].map(([label, value]) => (
          <div key={label} className="border-r border-white/[0.2] px-1 py-1.5 last:border-r-0">
            <dd className="font-bebas text-2xl leading-none text-white">{value}</dd>
            <dt className="text-xs font-semibold text-white/60">{label}</dt>
          </div>
        ))}
      </dl>
      {!players.length && <p className="py-4 text-base text-white/60">Nobody bought yet.</p>}
      {ROLES.map(([role, heading]) => {
        const group = players.filter((p) => p.role === role);
        if (!group.length) return null;
        return (
          <section key={role} className="mt-3">
            <h3 className="flex justify-between border-b-2 border-white pb-0.5 text-sm font-extrabold uppercase text-white">
              <span>{heading}</span><span>{group.length}</span>
            </h3>
            <ul>
              {group.map((p) => (
                <li key={p._id} className="flex items-baseline justify-between gap-2 border-b border-white/[0.14] py-1.5 text-base text-white">
                  <span className="min-w-0 font-semibold">
                    {p.name}{isOverseasPlayer(p) && <span className="ml-1 text-xs text-sky-400" title="Overseas">✈</span>}
                  </span>
                  {p.soldPrice != null && <span className="flex-shrink-0 text-sm font-bold tabular-nums">₹{formatCroreAmount(p.soldPrice)}</span>}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
