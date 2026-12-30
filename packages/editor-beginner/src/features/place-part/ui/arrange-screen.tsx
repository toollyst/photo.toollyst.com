'use client';

import {
  type Arrangement,
  arrangeSteps,
  artboardsOf,
  readingOrder,
} from '@photo/doc';
import {
  layerFrame,
  msg,
  type Photo,
  pictureAspect,
  usePicked,
  useT,
} from '@photo/editor';
import type { Rect } from '@photo/engine';
import { Switch } from '@photo/ui/components/switch';
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  AlignEndHorizontalIcon,
  AlignEndVerticalIcon,
  AlignStartHorizontalIcon,
  AlignStartVerticalIcon,
  CircleDashedIcon,
  Columns3Icon,
  Grid3x3Icon,
  Rows3Icon,
} from 'lucide-react';
import { useId, useState } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { type WayOf, Ways } from '../../../shared/ui/ways';
import { useLiveForm } from '../model/live-form';

type Kind = 'grid' | 'row' | 'column' | 'circle';
const KINDS: readonly WayOf<Kind>[] = [
  { way: 'grid', name: msg('Grid'), icon: Grid3x3Icon, says: '' },
  { way: 'row', name: msg('Row'), icon: Columns3Icon, says: '' },
  { way: 'column', name: msg('Column'), icon: Rows3Icon, says: '' },
  { way: 'circle', name: msg('Circle'), icon: CircleDashedIcon, says: '' },
];

type Side = 'start' | 'center' | 'end';
/** Which side of a row, or of a column, they line up on. */
const SIDES = {
  row: [
    { side: 'start', name: msg('Align top'), icon: AlignStartHorizontalIcon },
    {
      side: 'center',
      name: msg('Align middles'),
      icon: AlignCenterHorizontalIcon,
    },
    { side: 'end', name: msg('Align bottom'), icon: AlignEndHorizontalIcon },
  ],
  column: [
    { side: 'start', name: msg('Align left'), icon: AlignStartVerticalIcon },
    {
      side: 'center',
      name: msg('Align centers'),
      icon: AlignCenterVerticalIcon,
    },
    { side: 'end', name: msg('Align right'), icon: AlignEndVerticalIcon },
  ],
} as const;

type Where = 'here' | 'canvas' | 'artboard';

type Laid = {
  kind: Kind | null;
  columns: number;
  /** Pixels between them. */
  gap: number;
  align: Side;
  start: number;
  turn: boolean;
  where: Where;
};

/** Laid out in a grid, a row, a column or a circle, seen as it is set. */
function ArrangeScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const picked = usePicked((s) => s.ids);
  const lay = useLiveForm(photo, 'Arrange');
  const { width, height } = layerFrame(photo);
  const short = Math.min(width, height);
  // As they are read as it opens: laying them out doesn't change who is first.
  const [ids] = useState(() =>
    readingOrder(photo, picked, { size: layerFrame(photo), pictureAspect }),
  );
  const [laid, setLaid] = useState<Laid>(() => ({
    kind: null,
    columns: Math.max(1, Math.ceil(Math.sqrt(ids.length))),
    gap: Math.round(short / 50),
    align: 'center',
    start: 0,
    turn: false,
    where: 'here',
  }));
  const boards = artboardsOf(photo)?.boards ?? [];
  const change = (part: Partial<Laid>) => {
    const next = { ...laid, ...part };
    setLaid(next);
    const { kind } = next;
    if (!kind) return;
    const how: Arrangement =
      kind === 'grid'
        ? { kind, columns: next.columns }
        : kind === 'circle'
          ? { kind, start: next.start, turn: next.turn }
          : { kind, align: next.align };
    const [board] = boards;
    const within: Rect | 'here' | undefined =
      next.where === 'here'
        ? 'here'
        : next.where === 'artboard' && board
          ? {
              x: board.x / width,
              y: board.y / height,
              width: board.width / width,
              height: board.height / height,
            }
          : undefined;
    lay((start) =>
      arrangeSteps(start, ids, how, {
        within,
        gap: next.gap / short,
        size: { width, height },
        pictureAspect,
      }),
    );
  };
  const mostGap = Math.max(20, Math.round(short / 4));
  const wheres: { where: Where; name: string }[] = [
    { where: 'here', name: msg('Where they are') },
    { where: 'canvas', name: msg('The photo') },
    ...(boards.length === 1
      ? [{ where: 'artboard', name: msg('The artboard') } as const]
      : []),
  ];
  const { kind } = laid;
  return (
    <div className="grid grid-cols-1 gap-3">
      <div
        role="toolbar"
        aria-label={t('Laid out in')}
        className="flex flex-wrap gap-1"
      >
        <Ways
          ways={KINDS}
          now={kind as Kind}
          onPick={(way) => change({ kind: way })}
        />
      </div>
      {kind ? (
        <>
          <div
            role="toolbar"
            aria-label={t('Laid out over')}
            className="flex flex-wrap gap-1"
          >
            {wheres.map(({ where, name }) => (
              <BarChip
                key={where}
                data-where={where}
                pressed={laid.where === where}
                onClick={() => change({ where })}
              >
                {t(name)}
              </BarChip>
            ))}
          </div>
          {kind === 'grid' ? (
            <ValueLine
              id={`${id}-columns`}
              name={t('Columns')}
              value={laid.columns}
              least={1}
              most={ids.length}
              toSlider={(at) => (at - 1) / Math.max(1, ids.length - 1)}
              fromSlider={(at) => Math.round(1 + at * (ids.length - 1))}
              onChange={(columns) => change({ columns })}
            />
          ) : null}
          <ValueLine
            id={`${id}-gap`}
            name={t('Space between')}
            unit="px"
            value={laid.gap}
            least={0}
            most={mostGap * 4}
            toSlider={(at) => at / mostGap}
            fromSlider={(at) => Math.round(at * mostGap)}
            onChange={(gap) => change({ gap })}
          />
          {kind === 'row' || kind === 'column' ? (
            <div className="flex gap-1">
              {SIDES[kind].map(({ side, name, icon: Icon }) => (
                <BarTile
                  key={side}
                  data-side={side}
                  label={t(name)}
                  pressed={laid.align === side}
                  onClick={() => change({ align: side })}
                  icon={<Icon className="size-4" />}
                  className="size-9 pointer-coarse:size-11"
                />
              ))}
            </div>
          ) : null}
          {kind === 'circle' ? (
            <>
              <ValueLine
                id={`${id}-start`}
                name={t('The first at')}
                unit="°"
                value={laid.start}
                least={-360}
                most={360}
                both
                toSlider={(at) => at / 180}
                fromSlider={(at) => Math.round(at * 180)}
                onChange={(start) => change({ start })}
              />
              <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
                <label
                  htmlFor={`${id}-turn`}
                  className="flex-1 text-(length:--text-ui) whitespace-nowrap"
                >
                  {t('Facing out')}
                </label>
                <Switch
                  id={`${id}-turn`}
                  checked={laid.turn}
                  onCheckedChange={(turn) => change({ turn })}
                />
              </div>
            </>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export const arrangeScreen: FeatureScreen = {
  id: 'arrange',
  Screen: ArrangeScreen,
};
