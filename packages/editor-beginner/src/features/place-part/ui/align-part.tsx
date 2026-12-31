'use client';

import { type Alignment, artboardsOf, spacingOf } from '@photo/doc';
import {
  cn,
  layerFrame,
  msg,
  type Photo,
  pictureAspect,
  usePicked,
  useT,
} from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignHorizontalDistributeCenterIcon,
  AlignHorizontalDistributeEndIcon,
  AlignHorizontalDistributeStartIcon,
  AlignHorizontalSpaceBetweenIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  AlignVerticalDistributeCenterIcon,
  AlignVerticalDistributeEndIcon,
  AlignVerticalDistributeStartIcon,
  AlignVerticalSpaceBetweenIcon,
  EllipsisIcon,
  type LucideIcon,
} from 'lucide-react';
import { Fragment, useState } from 'react';

import { useStill } from '../../../shared/lib/use/use-still';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { LengthNumber } from '../../../shared/ui/length-number';
import { lineUp } from '../model/line-up';

type Way = { how: Alignment; name: string; icon: LucideIcon };

export const SIDES: readonly Way[] = [
  { how: 'left', name: msg('Align left'), icon: AlignStartVerticalIcon },
  { how: 'center', name: msg('Align centers'), icon: AlignCenterVerticalIcon },
  { how: 'right', name: msg('Align right'), icon: AlignEndVerticalIcon },
  { how: 'top', name: msg('Align top'), icon: AlignStartHorizontalIcon },
  {
    how: 'middle',
    name: msg('Align middles'),
    icon: AlignCenterHorizontalIcon,
  },
  { how: 'bottom', name: msg('Align bottom'), icon: AlignEndHorizontalIcon },
];

/** An edge or the middle of each evenly apart, across and down. */
const EDGES: readonly (readonly Way[])[] = [
  [
    {
      how: 'distribute-left',
      name: msg('Left edges evenly'),
      icon: AlignHorizontalDistributeStartIcon,
    },
    {
      how: 'distribute-centers',
      name: msg('Centers evenly'),
      icon: AlignHorizontalDistributeCenterIcon,
    },
    {
      how: 'distribute-right',
      name: msg('Right edges evenly'),
      icon: AlignHorizontalDistributeEndIcon,
    },
  ],
  [
    {
      how: 'distribute-top',
      name: msg('Top edges evenly'),
      icon: AlignVerticalDistributeStartIcon,
    },
    {
      how: 'distribute-middles',
      name: msg('Middles evenly'),
      icon: AlignVerticalDistributeCenterIcon,
    },
    {
      how: 'distribute-bottom',
      name: msg('Bottom edges evenly'),
      icon: AlignVerticalDistributeEndIcon,
    },
  ],
];

export const SPACES = [
  {
    axis: 'x',
    how: 'distribute-horizontal',
    name: msg('Space across'),
    even: msg('Even out across'),
    mark: '↔',
    icon: AlignHorizontalSpaceBetweenIcon,
  },
  {
    axis: 'y',
    how: 'distribute-vertical',
    name: msg('Space down'),
    even: msg('Even out down'),
    mark: '↕',
    icon: AlignVerticalSpaceBetweenIcon,
  },
] as const;

const TILE = 'size-9 shrink-0 pointer-coarse:size-11';

/** What they line up to: each other, the photo, the artboard they are on, or one of them, which stays put. */
type To = 'selection' | 'canvas' | 'artboard' | 'one';

/**
 * Lining up what is picked (`ids`, one or more): what to, six ways, and the
 * space between them, said as it is and set to the pixel. One of them that
 * stays put is outlined on the photo, and another is it when pressed there.
 * Picking other things starts from each other again (`key` it by them).
 */
export function AlignPart({
  photo: now,
  ids,
  plain = false,
}: {
  photo: Photo;
  ids: readonly string[];
  /** In a part that has a name already. */
  plain?: boolean;
}) {
  const t = useT();
  const photo = useStill(now);
  const several = ids.length > 1;
  const still = usePicked((s) => (s.photoId === now.id ? s.still : null));
  const [asked, setAsked] = useState<Exclude<To, 'one'>>(
    several ? 'selection' : 'canvas',
  );
  const boards = artboardsOf(photo)?.boards.length ?? 0;
  const to: To =
    several && still
      ? 'one'
      : asked === 'artboard' && !boards
        ? 'canvas'
        : asked;
  const options = { to: to === 'one' && still ? still : to };
  const frame = layerFrame(photo);
  const spread = to === 'canvas' || to === 'artboard';
  const choices: { to: To; name: string }[] = [
    ...(several ? [{ to: 'selection', name: msg('Each other') } as const] : []),
    { to: 'canvas', name: msg('Photo') },
    ...(boards ? [{ to: 'artboard', name: msg('Artboard') } as const] : []),
    ...(several ? [{ to: 'one', name: msg('One of them') } as const] : []),
  ];
  const pick = (next: To) => {
    usePicked.setState({ still: next === 'one' ? (ids.at(-1) ?? null) : null });
    if (next !== 'one') setAsked(next);
  };
  return (
    <section
      aria-label={t('Align')}
      className={cn('grid grid-cols-1 gap-1.5', !plain && 'pr-2 pb-3')}
    >
      {plain ? null : (
        <h3 className="flex h-9 items-end pb-1 text-xs font-medium whitespace-nowrap">
          {t('Align')}
        </h3>
      )}
      {choices.length > 1 ? (
        <div
          role="toolbar"
          aria-label={t('Line up to')}
          className="flex flex-wrap gap-0.5"
        >
          {choices.map((choice) => (
            <BarChip
              key={choice.to}
              data-to={choice.to}
              pressed={choice.to === to}
              onClick={() => pick(choice.to)}
              className="px-2"
            >
              {t(choice.name, undefined, 'align')}
            </BarChip>
          ))}
        </div>
      ) : null}
      {to === 'one' ? (
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'The one outlined stays. Press another on the photo to change it.',
          )}
        </p>
      ) : null}
      <div className="flex justify-between">
        {SIDES.map(({ how, name, icon: Icon }) => (
          <BarTile
            key={how}
            data-align={how}
            label={t(name)}
            onClick={() => lineUp(now, ids, how, options)}
            icon={<Icon className="size-4" />}
            className={TILE}
          />
        ))}
      </div>
      {several ? (
        <div className="flex items-center gap-1">
          {SPACES.map(({ axis, how, name, even, mark, icon: Icon }) => {
            const space = spacingOf(photo, ids, axis, frame, pictureAspect);
            const length = axis === 'x' ? frame.width : frame.height;
            return (
              <Fragment key={axis}>
                <LengthNumber
                  photo={photo}
                  frame={frame}
                  axis={axis}
                  label={t(name)}
                  mark={mark}
                  open
                  value={space}
                  min={-length}
                  max={length * 10}
                  onChange={(px) =>
                    lineUp(
                      now,
                      ids,
                      how,
                      {
                        // Spaced out from the one that stays, or the first.
                        to: to === 'one' && still ? still : 'selection',
                        spacing: px / length,
                      },
                      `space:${axis}:${ids.join(',')}`,
                    )
                  }
                  className="min-w-0 flex-1"
                />
                <BarTile
                  data-even={axis}
                  label={t(even)}
                  disabled={ids.length < (spread ? 2 : 3)}
                  onClick={() => lineUp(now, ids, how, options)}
                  icon={<Icon className="size-4" />}
                  className={TILE}
                />
              </Fragment>
            );
          })}
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <BarTile
                  label={t('More ways to even out')}
                  disabled={ids.length < (spread ? 2 : 3)}
                  icon={<EllipsisIcon className="size-4" />}
                  className={TILE}
                />
              }
            />
            <DropdownMenuContent
              align="end"
              className="w-max whitespace-nowrap"
            >
              {EDGES.map((ways, index) => (
                <Fragment key={ways[0].how}>
                  {index ? <DropdownMenuSeparator /> : null}
                  {ways.map(({ how, name, icon: Icon }) => (
                    <DropdownMenuItem
                      key={how}
                      data-align={how}
                      onClick={() => lineUp(now, ids, how, options)}
                    >
                      <Icon />
                      {t(name)}
                    </DropdownMenuItem>
                  ))}
                </Fragment>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ) : null}
    </section>
  );
}
