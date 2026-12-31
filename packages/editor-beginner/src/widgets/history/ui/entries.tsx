'use client';

import { usePhotoStore, useT } from '@photo/editor';
import { useEffect } from 'react';

import { useFinger } from '../../../shared/lib/use/use-finger';
import { useRowWindow } from '../../../shared/lib/use/use-row-window';
import {
  type Moment,
  momentKey,
  OPENED,
} from '../../../shared/model/stage/moments';
import { historyRows } from '../lib/rows';
import { EntryMenu } from './entry-menu';
import { EntryRow } from './entry-row';

/** A line's height (`min-h-7`, a finger's `min-h-11`) and the room between lines, in px. */
const ROW = 28;
const FINGER_ROW = 44;
const GAP = 2;
/** Lines ready past each end of what is seen: over 100 px of a wheel, and few to put into words as the list opens. */
const AROUND = 4;

const NONE: readonly never[] = [];

/**
 * What was done to the photo, the newest on top, as it was opened at the
 * bottom. Only the lines near the screen are there, and only they are put
 * into words, however many there are.
 */
export function Entries({ photoId }: { photoId: string }) {
  const t = useT();
  const undo = usePhotoStore((s) => s.undoStack[photoId]) ?? NONE;
  const redo = usePhotoStore((s) => s.redoStack[photoId]) ?? NONE;
  const left = usePhotoStore((s) => s.leftStack[photoId]) ?? NONE;
  const cut = usePhotoStore((s) => s.historyCut[photoId]) ?? false;
  const rows = historyRows({ undo, redo, left, cut });
  const now = redo.length;
  const {
    ref,
    row,
    length,
    show,
    rows: shown,
  } = useRowWindow({
    count: rows.length,
    size: useFinger() ? FINGER_ROW : ROW,
    gap: GAP,
    keep: now,
    keyOf: (index) => rows[index]?.id ?? 'start',
    around: AROUND,
  });
  // Where the photo is stays in sight: as the list opens, and by Undo.
  useEffect(() => show(now), [show, now]);

  /** What a line stands for, to do something with; none before the first edit kept. */
  const momentAt = (index: number): Moment | null => {
    const each = rows[index];
    if (!each || (!each.entry && cut)) return null;
    return each.id === null ? OPENED : { kind: 'entry', id: each.id };
  };

  return (
    <EntryMenu photoId={photoId} at={momentAt}>
      {(about) => (
        <ol
          ref={ref}
          aria-label={t('Edits')}
          className="relative shrink-0"
          style={{ height: length }}
        >
          {shown.map(({ index, offset }) => {
            const each = rows[index];
            if (!each) return null;
            const moment = momentAt(index);
            return (
              <li
                key={each.id ?? 'start'}
                ref={row}
                data-index={index}
                aria-setsize={rows.length}
                aria-posinset={index + 1}
                style={{ transform: `translateY(${offset}px)` }}
                className="absolute inset-x-0 top-0"
              >
                <EntryRow
                  photoId={photoId}
                  row={each}
                  cut={cut}
                  alone={rows.length === 1}
                  open={!!moment && about === momentKey(moment)}
                />
              </li>
            );
          })}
        </ol>
      )}
    </EntryMenu>
  );
}
