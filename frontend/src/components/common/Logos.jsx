import React from 'react';

// Files in public/logos: one per team short name.
const url = (name) => `${process.env.PUBLIC_URL || ''}/logos/${name}.png`;

export function TeamLogo({ shortName, className = 'h-8 w-8' }) {
  if (!shortName) return null;
  return (
    <img src={url(String(shortName).toLowerCase())} alt="" aria-hidden="true" data-testid="team-logo"
      data-code={String(shortName).toLowerCase()}
      className={`team-logo flex-shrink-0 object-contain ${className}`}
      onError={(event) => { event.currentTarget.style.display = 'none'; }} />
  );
}
