'use client';

import type { AreaChange } from '@photo/doc';
import {
  changePieces,
  cn,
  formatKey,
  msg,
  pressFeature,
  setMaskHold,
  useAimedAt,
  useMaskHeld,
  usePieces,
  useT,
} from '@photo/editor';
import {
  SquareIcon,
  SquaresIntersectIcon,
  SquaresSubtractIcon,
  SquaresUniteIcon,
  SquareXIcon,
} from 'lucide-react';

import { BarTile } from '../../../shared/ui/glass';
import type { Piece } from '../lib/outline';
import { setAreaOptions, useShownChange } from '../model/options';

const CHANGES: {
  change: AreaChange;
  label: string;
  /** The keys that say it for one shape, held as it is started. */
  held?: string;
  icon: typeof SquareIcon;
}[] = [
  {
    change: 'replace',
    label: msg('New selection'),
    icon: SquareIcon,
  },
  {
    change: 'add',
    label: msg('Add to the selection'),
    held: 'shift',
    icon: SquaresUniteIcon,
  },
  {
    change: 'subtract',
    label: msg('Take from the selection'),
    held: 'alt',
    icon: SquaresSubtractIcon,
  },
  {
    change: 'intersect',
    label: msg('Keep where they cross'),
    held: 'shift+alt',
    icon: SquaresIntersectIcon,
  },
];

const PART_WORDS = {
  add: msg('Add'),
  subtract: msg('Subtract'),
  intersect: msg('Intersect'),
} as const;

/** Keys held alone, as the system writes them (⇧, or Shift). */
const heldLabel = (keys: string) =>
  formatKey(`${keys}+a`).slice(0, -1).replace(/\+$/, '');

/**
 * How the next shape changes what is selected, and what the keys held say
 * instead; for an outline being drawn, how that one does.
 */
export function ChangeButtons({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const shown = useShownChange(photoId);
  const drawing = usePieces(photoId).length > 0;
  // A part of a mask: it is never put in place of all there is.
  const hold = useMaskHeld(photoId);
  if (hold) {
    return (
      <div
        role="toolbar"
        aria-label={t('How it is combined')}
        className={cn('flex shrink-0 gap-1', className)}
      >
        {CHANGES.flatMap(({ change, icon: Icon }) =>
          change === 'replace' ? (
            []
          ) : (
            <BarTile
              key={change}
              label={t(PART_WORDS[change], undefined, 'mask')}
              pressed={hold.op === change}
              data-change={change}
              onClick={() => setMaskHold({ op: change })}
              icon={<Icon className="size-4" />}
              className="shrink-0 pointer-coarse:size-11"
            />
          ),
        )}
      </div>
    );
  }
  return (
    <div
      role="toolbar"
      aria-label={t('What the next shape does')}
      className={cn('flex shrink-0 gap-1', className)}
    >
      {CHANGES.map(({ change, label, held, icon: Icon }) => (
        <BarTile
          key={change}
          label={t(label)}
          shortcut={held && heldLabel(held)}
          pressed={shown === change}
          data-change={change}
          onClick={() => {
            if (!drawing) return setAreaOptions({ change });
            changePieces(photoId, ([first, ...rest]) => [
              { ...(first as Piece), change },
              ...rest,
            ]);
          }}
          icon={<Icon className="size-4" />}
          className="shrink-0 pointer-coarse:size-11"
        />
      ))}
    </div>
  );
}

/** Lets go of what is selected, on a phone's row. */
export function DeselectTile({ photoId }: { photoId: string }) {
  const t = useT();
  const selected = !!useAimedAt(photoId)?.area;
  return (
    <BarTile
      label={t('Deselect')}
      disabled={!selected}
      onClick={() => pressFeature(photoId, 'deselect')}
      icon={<SquareXIcon className="size-4" />}
      className="shrink-0 pointer-coarse:size-11"
    />
  );
}
