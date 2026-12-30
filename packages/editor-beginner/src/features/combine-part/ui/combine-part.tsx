'use client';

import { shapeOutlines } from '@photo/doc';
import {
  combinedOutlines,
  combineShapes,
  msg,
  type Photo,
  useT,
} from '@photo/editor';
import type { PathfinderOp, PathOp } from '@photo/engine';
import {
  CombineIcon,
  CropIcon,
  type LucideIcon,
  SquareDashedIcon,
  SquareSplitHorizontalIcon,
  SquareStackIcon,
  SquaresExcludeIcon,
  SquaresIntersectIcon,
  SquaresSubtractIcon,
  SquaresUniteIcon,
  SubtitlesIcon,
} from 'lucide-react';
import { useEffect, useMemo } from 'react';

import { lookAtMade, lookAway } from '../../../shared/model/made-look';
import { BarChip } from '../../../shared/ui/glass';

type CombineOp = PathOp | PathfinderOp;

/** One shape of all, by what most want first; then the ones that leave several. */
export const COMBINE_WAYS: readonly {
  op: CombineOp;
  name: string;
  icon: LucideIcon;
}[] = [
  { op: 'unite', name: msg('Add together'), icon: SquaresUniteIcon },
  { op: 'subtract', name: msg('Cut out the front'), icon: SquaresSubtractIcon },
  {
    op: 'intersect',
    name: msg('Only the overlap'),
    icon: SquaresIntersectIcon,
  },
  { op: 'exclude', name: msg('Without the overlap'), icon: SquaresExcludeIcon },
  { op: 'minus_back', name: msg('Cut out the back'), icon: SquareStackIcon },
  { op: 'divide', name: msg('Into pieces'), icon: SquareSplitHorizontalIcon },
  { op: 'trim', name: msg('Hide what is covered'), icon: SubtitlesIcon },
  { op: 'merge', name: msg('Join the same colors'), icon: CombineIcon },
  { op: 'crop', name: msg('Crop to the front'), icon: CropIcon },
  { op: 'outline', name: msg('Only the edges'), icon: SquareDashedIcon },
];

/** The shapes picked together made one, or pieces; with a mouse on a button, what it would make is outlined on the photo first. */
export function CombinePart({
  photo,
  ids,
}: {
  photo: Photo;
  ids: readonly string[];
}) {
  const t = useT();
  const { steps, groups } = photo;
  // biome-ignore lint/correctness/useExhaustiveDependencies: what they are, nothing else of the photo
  const count = useMemo(
    () => shapeOutlines(photo, ids, { width: 1, height: 1 }).stepIds.length,
    [steps, groups, ids],
  );
  useEffect(() => lookAway, []);
  if (count < 2) return null;
  return (
    <section aria-label={t('Combine shapes')} className="pr-2 pb-3">
      <h3 className="flex h-10 items-center text-xs font-medium whitespace-nowrap">
        {t('Combine shapes')}
      </h3>
      <div className="flex flex-wrap gap-1">
        {COMBINE_WAYS.map(({ op, name, icon: Icon }) => {
          const look = () =>
            lookAtMade(photo.id, op, () => combinedOutlines(photo.id, ids, op));
          return (
            <BarChip
              key={op}
              data-combine={op}
              onPointerEnter={(event) =>
                event.pointerType === 'mouse' && look()
              }
              onPointerLeave={lookAway}
              onFocus={(event) =>
                event.currentTarget.matches(':focus-visible') && look()
              }
              onBlur={lookAway}
              onClick={() => {
                lookAway();
                void combineShapes(photo.id, ids, op);
              }}
            >
              <Icon className="size-4" />
              {t(name)}
            </BarChip>
          );
        })}
      </div>
    </section>
  );
}
