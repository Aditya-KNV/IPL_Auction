import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { PANEL_TEAMS } from './panelTeams';
import { textOn, calm } from '../../utils/teamColors';

const photoUrl = (code) => `${process.env.PUBLIC_URL || ''}/players/${code.toLowerCase()}.jpg`;

// The players, one over another so each is loaded before its turn.
const Players = ({ now }) => (
  <div aria-hidden="true" className="auth-photos pointer-events-none absolute inset-y-0 right-0 w-[62%] lg:w-[72%]">
    {PANEL_TEAMS.map((team, i) => (
      <img key={team.code} src={photoUrl(team.code)} alt=""
        className={`absolute inset-0 h-full w-full object-cover object-top transition-opacity duration-500 ${i === now ? 'opacity-100' : 'opacity-0'}`} />
    ))}
  </div>
);

const Hammer = ({ onStrike }) => (
  <svg viewBox="0 -50 230 210" aria-hidden="true" className="mx-auto mb-1 block h-14 lg:mb-[min(12px,1vh)] lg:h-[min(150px,13vh)] lg:min-h-[64px] w-auto overflow-visible">
    <g stroke="#141414" strokeWidth="3" strokeLinejoin="round">
      <path d="M12 142 Q12 136 22 136 L102 136 Q112 136 112 142 L112 152 Q112 158 102 158 L22 158 Q12 158 12 152 Z" fill="#5A260F" />
      <rect x="24" y="126" width="76" height="10" rx="4" fill="#8A4318" />
      <rect x="10" y="143" width="104" height="6" rx="2" fill="#FFC233" />
      <g className="auth-knock" onAnimationIteration={onStrike}>
        <path d="M84 75 L98 75 Q104 79 116 79 L184 77 Q190 72 196 74 Q200 70 210 72 Q220 75 220 83 Q220 91 210 94 Q200 96 196 92 Q190 94 184 89 L116 87 Q104 87 98 91 L84 91 Z" fill="#8A4318" />
        <path d="M40 56 Q34 83 40 110 L84 110 Q90 83 84 56 Z" fill="#8A4318" />
        <rect x="32" y="40" width="60" height="18" rx="7" fill="#6B3012" />
        <rect x="32" y="108" width="60" height="18" rx="7" fill="#6B3012" />
        <rect x="36" y="57" width="52" height="7" fill="#FFC233" />
        <rect x="36" y="102" width="52" height="7" fill="#FFC233" />
        <rect x="36" y="78" width="52" height="10" fill="#FFC233" />
        <rect x="182" y="74" width="7" height="18" rx="2" fill="#FFC233" />
        <path d="M48 67 L48 99" stroke="#C77A3C" strokeWidth="5" strokeLinecap="round" />
      </g>
    </g>
  </svg>
);

const TABS = [['signin', '/login', 'Sign in'], ['signup', '/register', 'Create account']];

export function AuthField({ id, label, error, shown, onToggle, type, ...input }) {
  return (
    <div className="mb-[min(18px,1.8vh)]">
      <label htmlFor={id} className="mb-1.5 block text-sm font-bold text-white">{label}</label>
      <div className={`flex border-2 bg-surface ${error ? 'border-bid-red' : 'border-white'}`}>
        <input id={id} type={onToggle && shown ? 'text' : type} {...input}
          className="h-[min(50px,6.4vh)] min-h-[40px] min-w-0 flex-1 bg-transparent px-3.5 text-base text-white" />
        {onToggle && (
          <button type="button" onClick={onToggle} aria-label={`${shown ? 'Hide' : 'Show'} ${label.toLowerCase()}`}
            className="min-w-[68px] text-sm font-extrabold text-white">
            {shown ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {error && <p className="mt-1 text-xs font-semibold text-bid-red">{error}</p>}
    </div>
  );
}

// Sign in and Create account: a team-coloured panel beside the form.
export default function AuthShell({ mode, heading, cta, busy, error, onSubmit, children }) {
  // The next team comes on each time the hammer hits the block.
  const [turn, setTurn] = useState(0);
  const now = turn % PANEL_TEAMS.length;
  const team = PANEL_TEAMS[now];
  const colour = calm(team.colour);
  const paint = { background: colour, color: textOn(colour) };

  return (
    <div className="flex min-h-screen flex-col bg-obsidian">
      <div className="flex flex-1 flex-col lg:flex-row">
        <section className="relative isolate flex min-w-0 flex-col justify-between gap-3 overflow-hidden px-4 py-4 transition-colors duration-500 min-h-[180px] lg:flex-[3] lg:px-12 lg:py-[min(48px,4vh)]"
          style={paint}>
          <Players now={now} />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-1/2"
            style={{ background: `linear-gradient(0deg, ${colour} 8%, transparent)` }} />
          <span className="font-wide relative text-lg font-extrabold lg:text-2xl">IPL Auction</span>
          <div className="relative">
            <p className="font-bebas auth-headline text-[40px] uppercase leading-[0.88] lg:text-[clamp(56px,min(7.5vw,13vh),140px)]">
              Raise the <br className="hidden lg:inline" />paddle.<br />Build your <br className="hidden lg:inline" />squad.
            </p>
            <p className="mt-2 text-xs font-bold lg:mt-4 lg:text-sm">
              {team.player} · {team.code}
            </p>
          </div>
        </section>

        <main className="flex min-w-0 items-center justify-center px-5 py-3 lg:flex-[2] lg:py-[min(32px,2vh)]">
          <form className="auth-rise w-full max-w-[400px]" noValidate onSubmit={onSubmit}>
            <Hammer onStrike={() => setTurn((n) => n + 1)} />
            <nav aria-label="Sign in or create account" className="mb-[min(24px,2vh)] grid grid-cols-2 border-2 border-white">
              {TABS.map(([key, to, label]) => (
                <Link key={key} to={to} aria-current={mode === key ? 'page' : undefined}
                  className={`flex h-11 items-center justify-center text-[17px] font-extrabold ${mode === key ? 'bg-neon text-black' : 'text-white'}`}>
                  {label}
                </Link>
              ))}
            </nav>

            <h1 key={mode} className="auth-slam font-bebas mb-[min(20px,2vh)] text-[min(60px,7vh)] uppercase leading-[0.92] text-white">
              {heading}
            </h1>

            {error && <p role="alert" className="mb-3 border-2 border-bid-red px-3 py-2 text-sm font-semibold text-bid-red">{error}</p>}
            {children}

            <button type="submit" disabled={busy}
              className="font-wide mt-1 h-[clamp(52px,8vh,72px)] w-full border-2 border-white text-2xl font-black transition hover:brightness-110 active:scale-[0.98] disabled:opacity-60"
              style={{ ...paint, boxShadow: '3px 3px 0 rgb(var(--fg) / 0.5)' }}>
              {cta}
            </button>
          </form>
        </main>
      </div>
    </div>
  );
}
