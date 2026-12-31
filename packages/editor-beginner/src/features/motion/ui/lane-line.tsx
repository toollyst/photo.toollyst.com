'use client';

import { cn, usePlayer, useT } from '@photo/editor';
import { Music2Icon } from 'lucide-react';
import { Fragment, type ReactNode } from 'react';

import type { Lane, MotionRow } from '../model/motion';

/** The layers' names, staying at the side as the rest is moved along. */
export const NAMES =
  'sticky left-0 w-40 shrink-0 border-r bg-sidebar max-sm:w-24';
/** Room before its start, for a mark there. */
export const START = 10;

/** A line of the timeline: what is on it by its name, and its bars. */
export function LaneLine({
  lane: { rows },
  nameOf,
  picked,
  onPick,
  children,
}: {
  lane: Lane;
  nameOf: (row: MotionRow) => string;
  picked: readonly string[];
  /** `adds`: with what is picked, ⇧ or ⌘ held. */
  onPick: (row: MotionRow, adds: boolean) => void;
  children: (row: MotionRow, isPicked: boolean) => ReactNode;
}) {
  const t = useT();
  const [first] = rows;
  const own = rows.filter(({ id }) => picked.includes(id));
  const isSound = first.clip?.kind === 'sound';
  const names = new Set((own.length === 1 ? own : rows).map(nameOf));
  const name =
    names.size === 1 ? [...names][0] : isSound ? t('Sounds') : t('Videos');
  /** Of several, the one the playhead is on. */
  const atPlayhead = () => {
    const { time } = usePlayer.getState();
    return rows.find(({ start, end }) => time >= start && time < end) ?? first;
  };
  return (
    <div className="flex border-b border-border/60">
      {/* Whole, on as many lines as it takes: the row is as tall. */}
      <button
        type="button"
        data-row-name
        aria-pressed={own.length > 0}
        onClick={(event) =>
          onPick(atPlayhead(), event.shiftKey || event.metaKey || event.ctrlKey)
        }
        className={cn(
          NAMES,
          'z-20 min-h-8 px-2 py-1 text-left text-xs [overflow-wrap:anywhere] outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:min-h-11',
          own.length > 0 && 'bg-accent text-accent-foreground hover:bg-accent',
        )}
      >
        {isSound ? (
          <Music2Icon
            aria-hidden
            className="mr-1 inline size-3 align-[-0.125em] text-muted-foreground"
          />
        ) : null}
        {name}
      </button>
      <div
        className={cn('flex-1', own.length > 0 && 'bg-accent/40')}
        style={{ paddingLeft: START }}
      >
        <div
          className={cn(
            'relative h-full min-h-8 pointer-coarse:min-h-11',
            first.clip && (isSound ? 'min-h-10' : 'min-h-14'),
            first.clip && !isSound && 'pointer-coarse:min-h-14',
          )}
        >
          {rows.map((row) => (
            <Fragment key={row.id}>
              {children(row, picked.includes(row.id))}
            </Fragment>
          ))}
        </div>
      </div>
    </div>
  );
}
