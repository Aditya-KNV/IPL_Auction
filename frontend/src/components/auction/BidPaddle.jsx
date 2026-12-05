import React from 'react';
import { TeamLogo } from '../common/Logos';

const DEPTH = 8; // slices stacked behind the face to give the paddle its thickness

// The leading team's paddle, raised over the block. Drawn with CSS 3D and sized
// in em, so the font size on the wrapper sets how big it is. Give it a key that
// changes with each bid and it is raised again.
export default function BidPaddle({ team, className = '' }) {
  return (
    <div className={`paddle pointer-events-none ${className}`} data-testid="bid-paddle"
      data-team={team.shortName} aria-hidden="true">
      <div className="paddle-raise">
        <div className="paddle-sway">
          <span className="paddle-handle" />
          <span className="paddle-grip" />
          <span className="paddle-collar" />
          {Array.from({ length: DEPTH }, (_, i) => (
            <span key={i} className="paddle-disc paddle-edge" style={{ transform: `translateZ(${i - DEPTH}px)` }} />
          ))}
          <span className="paddle-disc paddle-face" style={{ borderColor: team.color }}>
            <TeamLogo shortName={team.shortName} className="h-[72%] w-[82%]" />
          </span>
        </div>
      </div>
    </div>
  );
}
