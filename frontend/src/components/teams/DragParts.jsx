import React from 'react';
import {
  closestCenter, pointerWithin, useSensor, useSensors, PointerSensor, KeyboardSensor, useDroppable,
} from '@dnd-kit/core';
import { sortableKeyboardCoordinates, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';

// Drags start from the grip only, so the rest of a row still scrolls on phones.
export const useDragSensors = () => useSensors(
  useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
  useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
);

// A row under the pointer wins over the list holding it (ids starting "zone-").
export const preferRows = (args) => {
  const hits = pointerWithin(args);
  if (!hits.length) return args.pointerCoordinates ? [] : closestCenter(args);
  const row = hits.find((hit) => !String(hit.id).startsWith('zone-'));
  return row ? [row] : hits;
};

export const Grip = React.forwardRef(({ label, ...props }, ref) => (
  <button ref={ref} type="button" aria-label={`Drag ${label}`}
    className="flex h-8 w-6 flex-shrink-0 cursor-grab touch-none select-none items-center justify-center text-base text-white/35 hover:text-white active:cursor-grabbing"
    {...props}>
    ⠿
  </button>
));

export const DropZone = ({ id, className = '', children }) => {
  const { setNodeRef, isOver } = useDroppable({ id });
  return (
    <div ref={setNodeRef} className={`rounded-lg ${isOver ? 'bg-neon/[0.07]' : ''} ${className}`}>
      {children}
    </div>
  );
};

// A list row that can be dragged to a new place. `children` gets the grip.
export const SortableRow = ({ id, data, label, className = '', children }) => {
  const {
    attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging,
  } = useSortable({ id, data });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`${className} ${isDragging ? 'opacity-40' : ''}`}>
      {children(<Grip ref={setActivatorNodeRef} label={label} {...attributes} {...listeners} />)}
    </li>
  );
};
