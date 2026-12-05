import React from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth }    from '../../context/AuthContext';
import { useSocket }  from '../../context/SocketContext';
import ThemeToggle    from './ThemeToggle';

const NAV_LINKS = [
  { to: '/',        label: 'Overview' },
  { to: '/room',    label: 'Rooms'    },
  { to: '/ranking', label: 'Rankings' },
  { to: '/players', label: 'Players'  },
];

export default function Navbar() {
  const { user, logout } = useAuth();
  const { connected }    = useSocket();
  const navigate         = useNavigate();
  const { pathname }     = useLocation();

  const handleLogout = () => { logout(); navigate('/login'); };

  return (
    <nav className="fixed top-0 inset-x-0 z-50 h-[57px] flex items-center px-5 justify-between bg-obsidian border-b-2 border-white">
      {/* Brand */}
      <Link to="/" className="flex items-center gap-2.5 flex-shrink-0">
        <span className="text-lg font-black text-white">IPL Auction</span>
      </Link>

      {user && (
        <>
          {/* Page nav */}
          <div className="hidden md:flex items-center gap-0.5 absolute left-1/2 -translate-x-1/2">
            {NAV_LINKS.map(({ to, label }) => {
              const active = pathname === to || (to !== '/' && pathname.startsWith(to));
              return (
                <Link key={to} to={to}
                  className={`px-3 py-1.5 font-bebas text-lg uppercase transition
                    ${active
                      ? 'bg-neon text-black'
                      : 'text-white/60 hover:text-white'
                    }`}>
                  {label}
                </Link>
              );
            })}
          </div>

          {/* Right side */}
          <div className="flex items-center gap-3">
            {/* Socket indicator */}
            <div className="flex items-center gap-1.5" title={connected ? 'Connected' : 'Disconnected'}>
              <span className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${connected ? 'bg-neon animate-live-blink' : 'bg-bid-red'}`} />
              <span className={`text-[13px] font-medium hidden sm:block ${connected ? 'text-white/35' : 'text-bid-red/60'}`}>
                {connected ? 'Live' : 'Offline'}
              </span>
            </div>

            <div className="w-px h-3.5 bg-white/[0.08]" />

            <ThemeToggle />

            <div className="w-px h-3.5 bg-white/[0.08]" />

            {/* User avatar + name */}
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-full bg-white/[0.07] border border-white/[0.09]
                              flex items-center justify-center text-[12px] font-bold text-white/55">
                {user.username?.[0]?.toUpperCase() ?? '?'}
              </div>
              <span className="text-[15px] text-white/45 hidden sm:block">{user.username}</span>
            </div>

            <button onClick={handleLogout}
              className="btn-ink px-3 py-1.5 text-xs">
              Sign out
            </button>
          </div>
        </>
      )}

      {!user && <ThemeToggle />}
    </nav>
  );
}
