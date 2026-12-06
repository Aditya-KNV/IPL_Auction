import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { DndContext, DragOverlay, useDraggable, useDroppable } from '@dnd-kit/core';
import ConfirmDialog from '../common/ConfirmDialog';
import { DropZone, Grip, preferRows, useDragSensors } from './DragParts';
import { MAX_OVERSEAS_PICKED, countOverseas, movePlayer } from '../../utils/lineupMoves';
import { isOverseasPlayer } from '../../utils/playerDisplay';

const XI_SIZE = 11;
const SUB_COUNT = 4;
const ROLE_NAME = { Batsman: 'Batter', Bowler: 'Bowler', 'All-Rounder': 'All-rounder', 'Wicket-Keeper': 'Keeper' };
const ROLE_ORDER = ['Wicket-Keeper', 'Batsman', 'All-Rounder', 'Bowler'];
const byRole = (a, b) => (ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role)) || a.name.localeCompare(b.name);

// What a batting position counts as in the machine score.
const slotTag = (position) => {
  if (position <= 3) return 'TOP';
  if (position <= 6) return 'MID';
  if (position <= 8) return 'LOW';
  return '';
};

const Heading = ({ children }) => (
  <p className="section-title mb-1">{children}</p>
);

const Name = ({ player }) => (
  <span className="flex min-w-0 flex-1 flex-col items-start sm:flex-row sm:items-center sm:gap-1.5">
    <span className="max-w-full truncate whitespace-normal break-words text-base font-semibold leading-tight text-white sm:whitespace-nowrap sm:text-xl">
      {player.name}
      {isOverseasPlayer(player) && <span className="ml-1 text-xs text-sky-400">✈</span>}
    </span>
    <span className="flex-shrink-0 border border-white px-1 text-[13px] font-bold leading-5 text-white/70 sm:text-sm">
      {ROLE_NAME[player.role] ?? player.role}
    </span>
  </span>
);

const SmallButton = (props) => (
  <button type="button"
    className="h-8 w-8 flex-shrink-0 rounded-lg border border-white/[0.12] text-xs text-white/60 hover:text-white disabled:opacity-20"
    {...props} />
);

function SquadRow({ player, children }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useDraggable({
    id: `squad:${player._id}`, data: { playerId: player._id },
  });
  return (
    <li ref={setNodeRef} {...listeners}
      className={`flex cursor-grab select-none items-center gap-1.5 rounded-lg bg-white/[0.03] py-1 pl-1 pr-2 active:cursor-grabbing ${isDragging ? 'opacity-40' : ''}`}>
      <Grip ref={setActivatorNodeRef} label={player.name} {...attributes} />
      <Name player={player} />
      {children}
    </li>
  );
}

// Asks where a player should go: every place is shown, open ones to pick.
function PositionPicker({ player, zone, ids, players, onPick, onClose }) {
  const label = (i) => (zone === 'xi' ? i + 1 : `S${i + 1}`);
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/70 p-3 sm:items-center" onClick={onClose}>
      <div role="dialog" aria-label={`Choose a place for ${player.name}`} onClick={(e) => e.stopPropagation()}
        className="panel w-full max-w-md p-4">
        <p className="section-title">{player.name}</p>
        <p className="mb-3 text-sm text-white/70">
          {zone === 'xi' ? 'Pick a batting position. Open places are lit; a filled place swaps its player along.' : 'Pick a sub place.'}
        </p>
        <div className={`grid gap-2 ${zone === 'xi' ? 'grid-cols-4' : 'grid-cols-2'}`}>
          {ids.map((id, i) => (
            // eslint-disable-next-line react/no-array-index-key
            <button key={i} type="button" data-open={!id} onClick={() => onPick(i)}
              className={`flex min-h-[52px] flex-col items-center justify-center border-2 px-1 py-1 text-center ${
                id ? 'border-white/30 text-white/50 hover:border-white' : 'border-neon bg-neon/10 text-neon'}`}>
              <span className="text-lg font-black leading-none">{label(i)}</span>
              <span className="w-full truncate text-[11px] font-semibold leading-tight">
                {id ? players[id]?.name?.split(' ').slice(-1)[0] : zone === 'xi' ? `${slotTag(i + 1) || 'open'}` : 'open'}
              </span>
            </button>
          ))}
        </div>
        <button type="button" onClick={onClose}
          className="mt-3 h-10 w-full border-2 border-white text-sm font-extrabold text-white hover:bg-white/[0.08]">Cancel</button>
      </div>
    </div>,
    document.body,
  );
}

// One numbered place. Anything can be dropped on it, and its player dragged off.
function Slot({ zone, index, id, player, count, onShift, onRemove }) {
  const drop = useDroppable({ id: `slot:${zone}:${index}`, data: { zone, index } });
  const drag = useDraggable({ id: `${zone}:${id ?? `empty-${index}`}`, data: { playerId: id }, disabled: !id });
  const number = zone === 'xi' && (
    <>
      <span className={`w-6 text-right text-lg font-black tabular-nums ${id ? 'text-neon' : 'text-white/30'}`}>{index + 1}</span>
      <span className="hidden w-8 text-[13px] font-bold text-white/50 sm:inline-block">{slotTag(index + 1)}</span>
    </>
  );
  return (
    <li ref={drop.setNodeRef} data-filled={!!id}
      className={`min-h-[50px] ${drop.isOver ? 'outline outline-2 outline-neon' : ''}`}>
      {id ? (
        <div ref={drag.setNodeRef} {...drag.listeners}
          className={`flex min-h-[50px] cursor-grab select-none items-center gap-1.5 bg-white/[0.03] py-1 pl-1 pr-2 active:cursor-grabbing ${drag.isDragging ? 'opacity-40' : ''}`}>
          <Grip ref={drag.setActivatorNodeRef} label={player.name} {...drag.attributes} />
          {number}
          <Name player={player} />
          {zone === 'xi' && (
            <>
              <SmallButton disabled={index === 0} aria-label={`Move ${player.name} up`}
                onClick={() => onShift(index, -1)}>▲</SmallButton>
              <SmallButton disabled={index === count - 1} aria-label={`Move ${player.name} down`}
                onClick={() => onShift(index, 1)}>▼</SmallButton>
            </>
          )}
          <SmallButton aria-label={`Remove ${player.name}`} onClick={() => onRemove(id)}>✕</SmallButton>
        </div>
      ) : (
        <div className="flex min-h-[50px] items-center gap-2 border border-dashed border-white/[0.1] px-2 py-1">
          {zone === 'xi' && <span className="ml-6" />}
          {number}
          <span className="flex-1 text-base text-white/40">Drag a player here</span>
        </div>
      )}
    </li>
  );
}

// The 11 or the subs, as fixed places.
function Slots({ zone, ids, players, onShift, onRemove }) {
  return (
    <DropZone id={`zone-${zone}`}>
      <ol className="space-y-1" data-testid={zone === 'xi' ? 'batting-order' : 'sub-list'}>
        {ids.map((id, index) => (
          // eslint-disable-next-line react/no-array-index-key
          <Slot key={index} zone={zone} index={index} id={id} player={players[id]} count={ids.length}
            onShift={onShift} onRemove={onRemove} />
        ))}
      </ol>
    </DropZone>
  );
}

// Choose 11 starters in batting order and 4 subs; everyone left over is the bench.
// Players can be dragged between the lists or picked with the buttons.
export default function LineupEditor({ squad, saved, busy, onSave, Action }) {
  const [draft, setDraft] = useState(null); // { xi: [ids in batting order], subs: [ids] } while editing
  const [dragging, setDragging] = useState(null);
  const [notice, setNotice] = useState('');
  const sensors = useDragSensors();
  const [askKeeper, setAskKeeper] = useState(false);
  const [placing, setPlacing] = useState(null); // { id, zone } while choosing a place

  const players = Object.fromEntries(squad.map((p) => [p._id, p]));
  // How many can be chosen: only four overseas players count towards the 15.
  const abroad = squad.filter(isOverseasPlayer).length;
  const usable = squad.length - abroad + Math.min(abroad, MAX_OVERSEAS_PICKED);
  const need = { xi: Math.min(XI_SIZE, usable) };
  need.sub = Math.min(SUB_COUNT, usable - need.xi);
  // Numbered places, null where empty; a player traded away leaves a gap.
  const places = (ids, size) => Array.from({ length: size }, (_, i) => (players[ids?.[i]] ? ids[i] : null));
  const lineup = draft ?? { xi: places(saved?.xi, need.xi), subs: places(saved?.subs, need.sub) };
  const { xi, subs } = lineup;
  const filled = { xi: xi.filter(Boolean).length, sub: subs.filter(Boolean).length };
  const picked = [...xi, ...subs].filter(Boolean);
  const overseas = countOverseas(picked, players);
  const complete = filled.xi === need.xi && filled.sub === need.sub && overseas <= MAX_OVERSEAS_PICKED;

  const move = (playerId, to, index) => {
    const { lineup: next, error } = movePlayer(lineup, playerId, to, index, { players });
    setNotice(error ?? '');
    if (next && JSON.stringify(next) !== JSON.stringify(lineup)) setDraft(next);
  };

  const shift = (index, step) => move(xi[index], 'xi', index + step);

  const onDragEnd = ({ active, over }) => {
    setDragging(null);
    if (!over) return;
    const { playerId } = active.data.current;
    const target = String(over.id);
    if (target.startsWith('zone-')) {
      const zone = target.slice(5);
      // Dropped on a list's empty space: leave players already in it where they are.
      if ((zone === 'xi' && xi.includes(playerId)) || (zone === 'sub' && subs.includes(playerId))) return;
      move(playerId, zone);
    } else {
      move(playerId, over.data.current.zone, over.data.current.index);
    }
  };

  const submit = async () => {
    setAskKeeper(false);
    if (await onSave({ xi: xi.filter(Boolean), subs: subs.filter(Boolean) })) setDraft(null);
  };
  const isKeeper = (id) => players[id]?.role === 'Wicket-Keeper';
  // A reminder only: the owner may save without a keeper.
  const save = () => (xi.some(isKeeper) ? submit() : setAskKeeper(true));

  // Plain render helper, so buttons keep focus between renders.
  const pickButton = (player, zone, label) => {
    const list = zone === 'xi' ? xi : subs;
    const on = list.includes(player._id);
    const full = !on && filled[zone] >= need[zone];
    const noOverseas = !picked.includes(player._id) && isOverseasPlayer(player) && overseas >= MAX_OVERSEAS_PICKED;
    return (
      <button type="button" aria-pressed={on} disabled={full || noOverseas}
        title={noOverseas ? `Already ${MAX_OVERSEAS_PICKED} overseas players chosen` : undefined}
        onClick={() => (on ? move(player._id, 'squad') : setPlacing({ id: player._id, zone }))}
        className={`h-8 w-11 flex-shrink-0 rounded-lg border text-sm font-black transition disabled:opacity-20 ${
          on ? 'border-neon bg-neon text-black' : 'border-white/[0.12] text-white/50'
        }`}>
        {label}
      </button>
    );
  };

  return (
    <div className="panel p-3">
      <p className="mb-3 text-base text-white/70">
        Starters <b className="text-neon">{filled.xi}/{need.xi}</b> · Subs <b className="text-neon">{filled.sub}/{need.sub}</b>
        {' '}· Overseas in 11 and subs <b className={overseas >= MAX_OVERSEAS_PICKED ? 'text-gold-bright' : 'text-neon'}>{overseas}/{MAX_OVERSEAS_PICKED}</b>
        {' '}· Drag ⠿ or use the buttons. The rest are your bench.
      </p>
      {notice && <p role="alert" className="mb-2 border-2 border-[#fff] bg-[#C4220F] px-3 py-2 text-base font-bold text-[#fff]">{notice}</p>}
      <DndContext sensors={sensors} collisionDetection={preferRows}
        onDragStart={({ active }) => { setNotice(''); setDragging(active.data.current.playerId); }}
        onDragCancel={() => setDragging(null)}
        onDragEnd={onDragEnd}>
        <div className="grid grid-cols-1 items-start gap-3 md:grid-cols-2">
          <div>
            <Heading>Squad</Heading>
            <DropZone id="zone-squad">
              <ul className="space-y-1" data-testid="squad-list">
                {[...squad].sort(byRole).map((player) => (
                  <SquadRow key={player._id} player={player}>
                    {pickButton(player, 'xi', 'XI')}
                    {pickButton(player, 'sub', 'SUB')}
                  </SquadRow>
                ))}
              </ul>
            </DropZone>
          </div>
          <div className="space-y-3">
            <div>
              <Heading>Batting order</Heading>
              <Slots zone="xi" ids={xi} players={players}
                onShift={shift} onRemove={(id) => move(id, 'squad')} />
            </div>
            {need.sub > 0 && (
              <div>
                <Heading>Subs</Heading>
                <Slots zone="sub" ids={subs} players={players} onRemove={(id) => move(id, 'squad')} />
              </div>
            )}
          </div>
        </div>
        <DragOverlay>
          {dragging && players[dragging] && (
            <div className="flex cursor-grabbing items-center gap-2 rounded-lg border border-neon bg-surface px-3 py-2 shadow-xl">
              <Name player={players[dragging]} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
      <div className="mt-3 flex gap-2">
        <Action primary className="flex-1" disabled={busy || !complete || (!draft && !!saved)} onClick={save}>
          {!draft && saved ? 'Line-up saved' : 'Save line-up'}
        </Action>
        {draft && <Action onClick={() => { setDraft(null); setNotice(''); }}>Undo changes</Action>}
      </div>
      {placing && (
        <PositionPicker player={players[placing.id]} zone={placing.zone} ids={placing.zone === 'xi' ? xi : subs}
          players={players}
          onPick={(index) => { move(placing.id, placing.zone, index); setPlacing(null); }}
          onClose={() => setPlacing(null)} />
      )}
      <ConfirmDialog
        open={askKeeper}
        title="You have missed a keeper"
        message={`There is no wicket-keeper in your 11. ${subs.some(isKeeper)
          ? 'You have one in the subs, who counts only if picked as the impact sub.'
          : 'With no keeper in the 12, the keeper score is −5.'} Save anyway? Cancel to go back and add one.`}
        confirmLabel="Save without keeper"
        onConfirm={submit}
        onCancel={() => setAskKeeper(false)}
      />
    </div>
  );
}
