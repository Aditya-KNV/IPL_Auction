import React from 'react';

// The dark heading row of a table.
export const TABLE_HEAD = { background: '#33332F', color: '#F2F0EB' };

// The title band at the top of a page, in your team's colour.
export default function PageBand({ title, children }) {
  return (
    <header className="border-b-2 border-white"
      style={{ background: 'var(--team, #3A5580)', color: 'var(--team-ink, #F2F0EB)' }}>
      <div className="page-width flex flex-wrap items-end justify-between gap-3 px-3 py-3 md:px-6">
        <h2 className="font-bebas text-[clamp(34px,6vw,56px)] uppercase leading-[0.9]">{title}</h2>
        {children && <div className="text-base font-extrabold md:text-lg">{children}</div>}
      </div>
    </header>
  );
}
