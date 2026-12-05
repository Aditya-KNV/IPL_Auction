import React from 'react';
import { DndContext, closestCenter } from '@dnd-kit/core';
import { SortableContext, arrayMove, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { SortableRow, useDragSensors } from './DragParts';

// An owner's ranking of the other teams, best first. Drag a row or use ▲ ▼.
export default function RankingList({ ranking, teams, onChange }) {
  const sensors = useDragSensors();

  const onDragEnd = ({ active, over }) => {
    if (!over || active.id === over.id) return;
    onChange(arrayMove(ranking, ranking.indexOf(active.id), ranking.indexOf(over.id)));
  };

  return (
    <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
      <SortableContext items={ranking} strategy={verticalListSortingStrategy}>
        <ol className="space-y-2" data-testid="ranking-list">
          {ranking.map((id, index) => (
            <SortableRow key={id} id={id} label={teams[id].name}
              className="flex items-center gap-2 rounded-xl border border-white/[0.06] bg-surface p-2">
              {(grip) => (
                <>
                  {grip}
                  <span className="w-6 text-center text-sm font-black tabular-nums text-neon">{index + 1}</span>
                  <span className="inline-block h-3 w-3 flex-shrink-0 rounded-full" style={{ background: teams[id].color }} />
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold text-white">
                    {teams[id].name}
                    {teams[id].owner && <span className="ml-1.5 text-xs font-normal text-white/35">{teams[id].owner}</span>}
                  </span>
                  {[['▲', -1, 'up', index === 0], ['▼', 1, 'down', index === ranking.length - 1]].map(([icon, step, word, off]) => (
                    <button key={word} type="button" disabled={off} aria-label={`Move ${teams[id].name} ${word}`}
                      onClick={() => onChange(arrayMove(ranking, index, index + step))}
                      className="h-9 w-9 flex-shrink-0 rounded-lg border border-white/[0.1] text-white/60 hover:text-white disabled:opacity-25">
                      {icon}
                    </button>
                  ))}
                </>
              )}
            </SortableRow>
          ))}
        </ol>
      </SortableContext>
    </DndContext>
  );
}
