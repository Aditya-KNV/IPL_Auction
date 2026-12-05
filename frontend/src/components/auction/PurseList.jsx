import React from 'react';
import { formatCroreAmount } from '../../utils/currency';
import { TeamLogo } from '../common/Logos';
import { calm } from '../../utils/teamColors';

// What each team in this room has left to spend.
export default function PurseList({ teams, myTeamId, leaderId }) {
  return (
    <ul>
      {teams.map((team) => {
        const id = String(team._id);
        const share = Math.min(100, Math.max(0, (team.remainingPurse / (team.purse || team.remainingPurse || 1)) * 100));
        return (
          <li key={id} className="border-b border-white py-2.5">
            <div className="mb-1.5 flex items-center gap-2 text-[17px] font-bold text-white">
              <TeamLogo shortName={team.shortName} />
              <span className="min-w-0 flex-1 truncate">
                {team.shortName}{id === String(myTeamId) ? ' (you)' : ''}
                {id === String(leaderId) && <span className="ml-2 text-xs font-semibold text-white/60">leading</span>}
              </span>
              <span>₹{formatCroreAmount(team.remainingPurse)}</span>
            </div>
            <div className="h-2 bg-surface-3">
              <div className="h-2 transition-[width] duration-700" style={{ width: `${share}%`, background: calm(team.color) }} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
