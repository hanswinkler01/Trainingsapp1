import { useRef, useState, type PointerEvent, type ReactNode } from 'react';

/**
 * SortableList — Drag&Drop-Reihenfolge per Pointer Events (Maus UND Touch).
 *
 * HTML5-Drag&Drop geht auf Touch nicht, deshalb pointerdown/move/up mit
 * setPointerCapture am Griff (⠿). Der Griff hat `touch-none`, damit auf dem
 * Handy nicht die Seite scrollt, während man zieht.
 *
 * Während des Ziehens wird die Liste live umsortiert (onReorder(next)),
 * beim Loslassen meldet onReorderEnd(next) die finale Reihenfolge —
 * gedacht zum Persistieren (z. B. POST /api/workouts/reorder).
 */

interface SortableListProps<T> {
  items: T[];
  getKey: (item: T) => string;
  /** Karten-Inhalt ohne <li>-Wrapper (bekommt dragging für optisches Feedback). */
  renderItem: (item: T, dragging: boolean) => ReactNode;
  /** Live-Callback bei jeder Verschiebung während des Drags. */
  onReorder: (next: T[]) => void;
  /** Callback beim Loslassen, wenn sich die Reihenfolge geändert hat. */
  onReorderEnd: (next: T[]) => void;
  className?: string;
  itemClassName?: string;
}

export function SortableList<T>({ items, getKey, renderItem, onReorder, onReorderEnd, className = '', itemClassName = '' }: SortableListProps<T>) {
  const [dragKey, setDragKey] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  // Mutable Drag-State (kein Re-Render pro Pointer-Move)
  const drag = useRef<{
    pointerId: number;
    key: string;
    from: number; // aktueller Index des gezogenen Elements (wandert beim Move mit)
    changed: boolean;
    last: T[]; // zuletzt berechnete Reihenfolge
    detach: () => void; // entfernt die window-Listener
  } | null>(null);

  /** Zielindex aus der Pointer-Y-Position: vor die erste Karte, deren Mitte unterhalb liegt. */
  const targetIndex = (clientY: number): number => {
    const els = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-sortable-key]') ?? []);
    for (let i = 0; i < els.length; i++) {
      const el = els[i];
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (clientY < r.top + r.height / 2) return i;
    }
    return els.length;
  };

  const startDrag = (e: PointerEvent<HTMLButtonElement>, key: string) => {
    if (drag.current) return; // nur ein Drag gleichzeitig
    const from = itemsRef.current.findIndex((it) => getKey(it) === key);
    if (from < 0) return;
    e.preventDefault();
    // Capture ist nur Best-Effort (bei synthetischen Pointer-Events ohne aktiven
    // Pointer schlägt es fehl) — die window-Listener unten fangen move/up immer ab.
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignorieren */
    }
    const d = {
      pointerId: e.pointerId,
      key,
      from,
      changed: false,
      last: itemsRef.current,
      detach: () => {},
    };
    const onMove = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== d.pointerId) return;
      ev.preventDefault();
      const target = targetIndex(ev.clientY);
      // gezogene Karte wird beim splice entfernt: Ziel hinter dem aktuellen Index um 1 korrigieren
      const to = target > d.from ? target - 1 : target;
      if (to === d.from) return;
      const next = [...itemsRef.current];
      const moved = next.splice(d.from, 1)[0];
      if (moved === undefined) return;
      next.splice(to, 0, moved);
      d.from = to;
      d.changed = true;
      d.last = next;
      onReorder(next);
    };
    const onUp = (ev: globalThis.PointerEvent) => {
      if (ev.pointerId !== d.pointerId) return;
      d.detach();
      drag.current = null;
      setDragKey(null);
      if (d.changed) onReorderEnd(d.last);
    };
    window.addEventListener('pointermove', onMove, { passive: false });
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    d.detach = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    drag.current = d;
    setDragKey(key);
  };

  return (
    <ul ref={listRef} className={`${className}${dragKey ? ' select-none' : ''}`}>
      {items.map((item) => {
        const key = getKey(item);
        const dragging = dragKey === key;
        return (
          <li key={key} data-sortable-key={key} className={itemClassName}>
            <div className={`flex items-center gap-1 ${dragging ? 'opacity-50' : ''}`}>
              {/* schmaler Drag-Handle — spart Breite für den Übungsnamen */}
              <button
                type="button"
                aria-label="Reihenfolge ändern — halten und ziehen"
                title="Per Drag & Drop verschieben"
                className={`flex h-9 w-6 shrink-0 cursor-grab touch-none items-center justify-center text-xs text-base-content/40 active:cursor-grabbing ${
                  dragging ? 'cursor-grabbing text-primary' : ''
                }`}
                onPointerDown={(e) => startDrag(e, key)}
              >
                ⠿
              </button>
              <div className="min-w-0 flex-1">{renderItem(item, dragging)}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
