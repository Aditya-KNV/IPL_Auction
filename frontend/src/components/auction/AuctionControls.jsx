import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import api            from '../../services/api';
import { useRoom }    from '../../context/RoomContext';
import ConfirmDialog  from '../common/ConfirmDialog';

const ICONS = {
  play: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M8 5.5v13a1 1 0 001.5.87l11-6.5a1 1 0 000-1.74l-11-6.5A1 1 0 008 5.5z" />
    </svg>
  ),
  pause: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M7 5.5A1.5 1.5 0 018.5 4h1A1.5 1.5 0 0111 5.5v13A1.5 1.5 0 019.5 20h-1A1.5 1.5 0 017 18.5v-13zm8 0A1.5 1.5 0 0116.5 4h1a1.5 1.5 0 011.5 1.5v13a1.5 1.5 0 01-1.5 1.5h-1a1.5 1.5 0 01-1.5-1.5v-13z" />
    </svg>
  ),
  zap: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
      <path d="M13.5 2.5L4.8 13.6a.75.75 0 00.59 1.21H11l-1.5 6.7a.5.5 0 00.87.44l9-11.4a.75.75 0 00-.59-1.21H13l1.5-6.4a.5.5 0 00-1-.4z" />
    </svg>
  ),
  stop: (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
      <rect x="6" y="6" width="12" height="12" rx="2" />
    </svg>
  ),
};

// Square, ruled buttons like the rest of the site. Start and Resume are the next
// step, so they are filled; End is marked in red.
const STYLES = {
  primary: 'border-white bg-neon text-black hover:brightness-110',
  plain: 'border-white bg-surface text-white hover:bg-white/[0.08]',
  danger: 'border-bid-red bg-surface text-bid-red hover:bg-bid-red/10',
};
const Btn = ({ onClick, disabled, variant = 'plain', icon, title, children }) => (
  <button type="button" onClick={onClick} disabled={disabled} title={title ?? children}
    className={`inline-flex h-10 items-center gap-2 border-2 px-3 text-sm font-extrabold transition active:scale-[0.96]
                disabled:cursor-not-allowed disabled:opacity-40 disabled:active:scale-100 sm:px-4 ${STYLES[variant]}`}>
    {icon}
    <span className={variant === 'primary' ? '' : 'sr-only sm:not-sr-only'}>{children}</span>
  </button>
);

const AccelConfigPopover = ({ onConfirm, onClose }) => {
  const [maxPicks, setMaxPicks] = useState(7);
  const ref = useRef(null);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [onClose]);

  return (
    <div ref={ref} className="panel absolute right-0 top-full z-50 mt-2 w-56 p-4">
      <p className="mb-0.5 text-sm font-extrabold text-white">Accelerated mode</p>
      <p className="mb-3 text-xs text-white/60">Max picks per team</p>

      <div className="mb-3 flex items-center justify-between gap-2">
        <button type="button" aria-label="Fewer picks" onClick={() => setMaxPicks(v => Math.max(0, v - 1))}
          className="h-10 w-10 border-2 border-white text-lg font-extrabold text-white hover:bg-white/[0.08]">−</button>
        <span className="font-bebas text-4xl tabular-nums text-white">{maxPicks}</span>
        <button type="button" aria-label="More picks" onClick={() => setMaxPicks(v => v + 1)}
          className="h-10 w-10 border-2 border-white text-lg font-extrabold text-white hover:bg-white/[0.08]">+</button>
      </div>

      <div className="flex gap-2">
        <button type="button" onClick={onClose}
          className="h-10 flex-1 border-2 border-white text-xs font-extrabold text-white hover:bg-white/[0.08]">
          Cancel
        </button>
        <button type="button" onClick={() => { onConfirm(maxPicks); onClose(); }}
          className="h-10 flex-1 border-2 border-white bg-neon text-xs font-extrabold text-black hover:brightness-110">
          Start
        </button>
      </div>
    </div>
  );
};

const ErrorToast = ({ message, onDone }) => {
  useEffect(() => { const t = setTimeout(onDone, 4000); return () => clearTimeout(t); }, [onDone]);
  // Portalled to <body> — see the comment in ConfirmDialog.jsx: a `backdrop-blur`
  // ancestor (the status strip) would otherwise confine this `fixed` element to its box.
  return createPortal(
    <div className="fixed top-[64px] right-4 z-[70] flex items-center gap-2
                    bg-bid-red/10 border border-bid-red/30 text-bid-red text-sm
                    px-4 py-3 rounded-xl shadow-2xl animate-fade-in max-w-xs">
      <svg className="w-4 h-4 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
        <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
      </svg>
      <span className="flex-1">{message}</span>
      <button onClick={onDone} className="text-bid-red/60 hover:text-bid-red flex-shrink-0">✕</button>
    </div>,
    document.body
  );
};

export default function AuctionControls({ session, onRefetch, onAccelerated, picking = false }) {
  const [loading,         setLoading]         = useState(false);
  const [showAccelConfig, setShowAccelConfig] = useState(false);
  const [showEndConfirm,  setShowEndConfirm]  = useState(false);
  const [error,           setError]           = useState(null);
  const { room } = useRoom();

  const action = async (endpoint) => {
    setLoading(true);
    try {
      await api.post(`/auction/${endpoint}`, { roomCode: room?.code });
      onRefetch();
    } catch (err) {
      setError(err.response?.data?.message || 'Something went wrong');
    } finally {
      setLoading(false);
    }
  };

  const { status } = session || {};
  const notStarted = !session || status === 'waiting';
  const roundRunning = session?.acceleratedPhase === 'running'; // one accelerated round at a time
  const betweenRounds = session?.acceleratedPhase === 'between'; // after a round: another one, or end

  return (
    <div className="relative flex items-center gap-1.5 sm:gap-2">
      {notStarted && (
        <Btn onClick={() => action('start')} disabled={loading} variant="primary" icon={ICONS.play}>Start</Btn>
      )}
      {status === 'active' && (
        <Btn onClick={() => action('pause')} disabled={loading} icon={ICONS.pause}>Pause</Btn>
      )}
      {/* Resume keeps its place between accelerated rounds (greyed out) so the other buttons do not shift. */}
      {status === 'paused' && (
        <Btn onClick={() => action('resume')} disabled={loading || betweenRounds} variant="primary" icon={ICONS.play}
          title={betweenRounds ? 'Start another accelerated round or end the auction' : undefined}>Resume</Btn>
      )}
      {(status === 'active' || status === 'paused') && onAccelerated && (
        <div className="relative">
          <Btn onClick={() => setShowAccelConfig(v => !v)} disabled={loading || roundRunning || picking} variant={betweenRounds ? 'primary' : undefined}
            title={roundRunning ? 'An accelerated round is running' : picking ? 'Picks are being collected' : undefined} icon={ICONS.zap}>Accel</Btn>
          {showAccelConfig && (
            <AccelConfigPopover onConfirm={onAccelerated} onClose={() => setShowAccelConfig(false)} />
          )}
        </div>
      )}
      {(status === 'active' || status === 'paused') && (
        <Btn onClick={() => setShowEndConfirm(true)} disabled={loading} variant="danger" icon={ICONS.stop}>
          End
        </Btn>
      )}

      <ConfirmDialog
        open={showEndConfirm}
        title="End the auction?"
        message="This closes the session for everyone in the room and cannot be undone."
        confirmLabel="End Auction"
        danger
        onConfirm={() => { setShowEndConfirm(false); action('end'); }}
        onCancel={() => setShowEndConfirm(false)}
      />

      {error && <ErrorToast message={error} onDone={() => setError(null)} />}
    </div>
  );
}
