import React, { useState } from 'react';
import { DndContext, DragOverlay, useDraggable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import ConfirmDialog from '../common/ConfirmDialog';
import { DropZone, Grip, SortableRow, preferRows, useDragSensors } from './DragParts';
import { MAX_OVERSEAS_XI, countOverseas, movePlayer } from '../../utils/lineupMoves';
import { isOverseasPlayer } from '../../utils/playerDisplay';

const XI_SIZE = 11;
const SUB_COUNT = 4;
const ROLE_SHORT = { Batsman: 'BAT', Bowler: 'BWL', 'All-Rounder': 'AR', 'Wicket-Keeper': 'WK' };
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
  <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-white/30">{children}</p>
);

const Name = ({ player }) => (
  <>
    <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
      {player.name}
      {isOverseasPlayer(player) && <span className="ml-1 text-xs text-sky-400">✈</span>}
    </span>
    <span className="text-[9px] font-bold text-white/35">{ROLE_SHORT[player.role]}</span>
  </>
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
    <li ref={setNodeRef}
      className={`flex items-center gap-1.5 rounded-lg bg-white/[0.03] py-1 pl-1 pr-2 ${isDragging ? 'opacity-40' : ''}`}>
      <Grip ref={setActivatorNodeRef} label={player.name} {...attributes} {...listeners} />
      <Name player={player} />
      {children}
    </li>
  );
}

// The 11 or the subs: filled rows that can be reordered, then the empty places.
function Slots({ zone, ids, size, players, onShift, onRemove }) {
  return (
    <DropZone id={`zone-${zone}`}>
      <SortableContext items={ids.map((id) => `${zone}:${id}`)} strategy={verticalListSortingStrategy}>
        <ol className="space-y-1" data-testid={zone === 'xi' ? 'batting-order' : 'sub-list'}>
          {ids.map((id, index) => {
            const player = players[id];
            return (
              <SortableRow key={id} id={`${zone}:${id}`} data={{ playerId: id, zone, index }} label={player.name}
                className="flex min-h-[42px] items-center gap-1.5 rounded-lg bg-white/[0.03] py-1 pl-1 pr-2">
                {(grip) => (
                  <>
                    {grip}
                    {zone === 'xi' && (
                      <>
                        <span className="w-5 text-right text-sm font-black tabular-nums text-neon">{index + 1}</span>
                        <span className="w-6 text-[9px] font-bold text-white/30">{slotTag(index + 1)}</span>
                      </>
                    )}
                    <Name player={player} />
                    {zone === 'xi' && (
                      <>
                        <SmallButton disabled={index === 0} aria-label={`Move ${player.name} up`}
                          onClick={() => onShift(index, -1)}>▲</SmallButton>
                        <SmallButton disabled={index === ids.length - 1} aria-label={`Move ${player.name} down`}
                          onClick={() => onShift(index, 1)}>▼</SmallButton>
                      </>
                    )}
                    <SmallButton aria-label={`Remove ${player.name}`} onClick={() => onRemove(id)}>✕</SmallButton>
                  </>
                )}
              </SortableRow>
            );
          })}
          {Array.from({ length: size - ids.length }, (_, i) => ids.length + i + 1).map((position) => (
            <li key={`empty-${position}`}
              className="flex min-h-[42px] items-center gap-2 rounded-lg border border-dashed border-white/[0.1] px-2 py-1">
              {zone === 'xi' && <span className="ml-6 w-5 text-right text-sm font-black tabular-nums text-white/30">{position}</span>}
              {zone === 'xi' && <span className="w-6 text-[9px] font-bold text-white/30">{slotTag(position)}</span>}
              <span className="flex-1 text-xs text-white/25">Drag a player here</span>
            </li>
          ))}
        </ol>
      </SortableContext>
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

  const players = Object.fromEntries(squad.map((p) => [p._id, p]));
  const inSquad = (ids) => (ids ?? []).filter((id) => players[id]);
  const lineup = draft ?? { xi: inSquad(saved?.xi), subs: inSquad(saved?.subs) };
  const { xi, subs } = lineup;
  const need = {
    xi: Math.min(XI_SIZE, squad.length),
    sub: Math.min(SUB_COUNT, squad.length - Math.min(XI_SIZE, squad.length)),
  };
  const overseas = countOverseas(xi, players);
  const complete = xi.length === need.xi && subs.length === need.sub && overseas <= MAX_OVERSEAS_XI;

  const move = (playerId, to, index) => {
    const { lineup: next, error } = movePlayer(lineup, playerId, to, index, { players, need });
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
    if (await onSave({ xi, subs })) setDraft(null);
  };
  const isKeeper = (id) => players[id]?.role === 'Wicket-Keeper';
  // A reminder only: the owner may save without a keeper.
  const save = () => (xi.some(isKeeper) ? submit() : setAskKeeper(true));

  // Plain render helper, so buttons keep focus between renders.
  const pickButton = (player, zone, label) => {
    const list = zone === 'xi' ? xi : subs;
    const on = list.includes(player._id);
    const full = !on && list.length >= need[zone];
    const noOverseas = !on && zone === 'xi' && isOverseasPlayer(player) && overseas >= MAX_OVERSEAS_XI;
    return (
      <button type="button" aria-pressed={on} disabled={full || noOverseas}
        title={noOverseas ? `Already ${MAX_OVERSEAS_XI} overseas players in the 11` : undefined}
        onClick={() => move(player._id, on ? 'squad' : zone)}
        className={`h-8 w-11 flex-shrink-0 rounded-lg border text-[11px] font-black transition disabled:opacity-20 ${
          on ? 'border-neon bg-neon text-black' : 'border-white/[0.12] text-white/50'
        }`}>
        {label}
      </button>
    );
  };

  return (
    <div className="rounded-xl border border-white/[0.07] bg-surface p-3">
      <p className="mb-2 text-xs text-white/50">
        Starters <b className="text-neon">{xi.length}/{need.xi}</b> · Subs <b className="text-neon">{subs.length}/{need.sub}</b>
        {' '}· Overseas in 11 <b className={overseas >= MAX_OVERSEAS_XI ? 'text-gold-bright' : 'text-neon'}>{overseas}/{MAX_OVERSEAS_XI}</b>
        {' '}· Drag ⠿ or use the buttons. The rest are your bench.
      </p>
      {notice && <p role="alert" className="mb-2 rounded-lg bg-bid-red/10 px-3 py-2 text-xs text-bid-red">{notice}</p>}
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
              <Slots zone="xi" ids={xi} size={need.xi} players={players}
                onShift={shift} onRemove={(id) => move(id, 'squad')} />
            </div>
            {need.sub > 0 && (
              <div>
                <Heading>Subs</Heading>
                <Slots zone="sub" ids={subs} size={need.sub} players={players} onRemove={(id) => move(id, 'squad')} />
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
