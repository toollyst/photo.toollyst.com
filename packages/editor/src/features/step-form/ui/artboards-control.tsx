'use client';

import {
  type Artboard,
  type ArtboardsProp,
  MAX_ARTBOARD_NAME,
  MAX_ARTBOARD_SIDE,
} from '@photo/engine';
import { freeArtboardName } from '@photo/engine-director';
import { Button } from '@photo/ui/components/button';
import { IconButton, NumberInput } from '@photo/ui-fields';
import { PlusIcon, XIcon } from 'lucide-react';
import { msg, useT } from '../../../shared/i18n';

const SIDES = [
  ['x', 'X', msg('{name} left'), -MAX_ARTBOARD_SIDE],
  ['y', 'Y', msg('{name} top'), -MAX_ARTBOARD_SIDE],
  ['width', 'W', msg('{name} width'), 1],
  ['height', 'H', msg('{name} height'), 1],
] as const;

/** Room between a new page and the last, in pixels. */
const GAP = 100;

/** A page the size of the last, to its right; a square for the first. */
function nextBoard(boards: readonly Artboard[]): Artboard {
  const last = boards.at(-1);
  const name = freeArtboardName(boards);
  return last
    ? { ...last, name, x: last.x + last.width + GAP }
    : { name, x: 0, y: 0, width: 1080, height: 1080 };
}

/**
 * The pages of a design: each page's name, and where it is and how big
 * in pixels of the canvas, with Remove; Add puts a page like the last to
 * its right (the canvas does not grow by itself here).
 */
export function ArtboardsControl({
  id,
  spec,
  value,
  onChange,
}: {
  id: string;
  spec: ArtboardsProp;
  value: Artboard[];
  onChange: (value: Artboard[]) => void;
}) {
  const t = useT();
  const set = (index: number, board: Artboard) =>
    onChange(value.map((each, i) => (i === index ? board : each)));
  return (
    <div id={id} className="grid grid-cols-1 gap-2">
      {value.length ? (
        <ul className="grid grid-cols-1 gap-2">
          {value.map((board, index) => (
            <li
              // biome-ignore lint/suspicious/noArrayIndexKey: pages are kept in order, by place
              key={index}
              className="grid grid-cols-1 gap-1.5 rounded-xl border p-2"
            >
              <span className="flex min-w-0 items-center gap-1.5">
                <input
                  type="text"
                  aria-label={t('{name} name', { name: board.name })}
                  value={board.name}
                  maxLength={MAX_ARTBOARD_NAME}
                  onChange={(event) =>
                    set(index, { ...board, name: event.target.value })
                  }
                  className="h-8 w-full min-w-0 flex-1 rounded-xl border border-transparent bg-input/50 px-2.5 text-sm outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30"
                />
                <IconButton
                  label={t('Remove {name}', { name: board.name })}
                  icon={<XIcon />}
                  className="shrink-0"
                  onClick={() => onChange(value.filter((_, i) => i !== index))}
                />
              </span>
              <span className="grid grid-cols-2 gap-1.5">
                {SIDES.map(([key, letter, name, min]) => (
                  <span key={key} className="flex min-w-0 items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className="w-3 shrink-0 font-mono text-[11px] text-muted-foreground"
                    >
                      {letter}
                    </span>
                    <NumberInput
                      label={t(name, { name: board.name })}
                      value={board[key]}
                      min={min}
                      max={MAX_ARTBOARD_SIDE}
                      step={1}
                      unit="px"
                      onChange={(n) =>
                        set(index, { ...board, [key]: Math.round(n) })
                      }
                      className="min-w-0 flex-1"
                    />
                  </span>
                ))}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="justify-self-start"
        disabled={value.length >= spec.max}
        onClick={() => onChange([...value, nextBoard(value)])}
      >
        <PlusIcon />
        {t('Add artboard')}
      </Button>
    </div>
  );
}
