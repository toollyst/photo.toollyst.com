'use client';

import { selectedThing, takesPins } from '@photo/doc';
import {
  cn,
  msg,
  type Photo,
  toolOf,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  regridWarp,
  type WarpMade,
  type WarpStyle,
  warpStyle,
} from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { NumberInput } from '@photo/ui-fields';
import { RotateCcwIcon } from 'lucide-react';
import { useId } from 'react';

import { pressTool } from '../../../shared/lib/photo-layers';
import { bendable, bentOf } from '../../../shared/model/tools/bent-box';
import { PINS, THREE_D, WALLS } from '../../../shared/model/tools/three-d';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { CORNERS, putCorners, putWarp, useWarpGrid, WARP } from '../model/bend';
import { STYLES, stylePath } from '../model/styles';

const GRIDS = [3, 4, 5] as const;
/** The most points a grid has across or down: Photoshop's custom grid. */
const MOST = 50;
const TILE = { width: 40, height: 28 };

const useBent = (photoId: string) => {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const stepId = photo && bendable(photo);
  const bent = photo && stepId ? bentOf(photo, stepId) : null;
  return stepId && bent ? { stepId, bent } : null;
};

/** The warps there are, as little grids bent that way. */
function Styles({
  made,
  onPick,
  className,
}: {
  made: WarpMade | undefined;
  onPick: (style: WarpStyle) => void;
  className?: string;
}) {
  const t = useT();
  return (
    <fieldset
      aria-label={t('Warp style')}
      className={cn('m-0 min-w-0 gap-1 border-0 p-0', className)}
    >
      {STYLES.map(({ style, name }) => (
        <button
          key={style}
          type="button"
          data-warp-style={style}
          aria-pressed={made?.style === style}
          onClick={() => onPick(style)}
          className="flex min-h-14 min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-1.5 text-2xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:text-foreground"
        >
          <svg
            aria-hidden="true"
            viewBox={`-1 -1 ${TILE.width + 2} ${TILE.height + 2}`}
            className="h-7 w-10 fill-none stroke-current"
          >
            <path d={stylePath(style, TILE.width, TILE.height)} />
          </svg>
          <span className="whitespace-nowrap">{t(name)}</span>
        </button>
      ))}
    </fieldset>
  );
}

/** Warp: a ready-made one and how much, or a grid whose points are moved by hand. */
export function WarpOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const [bend, across, down, columnsId, rowsId] = [
    useId(),
    useId(),
    useId(),
    useId(),
    useId(),
  ];
  const grid = useWarpGrid();
  const on = useBent(photoId);
  if (!on) return null;
  const { stepId, bent } = on;
  const { mesh } = bent;
  const made = mesh?.made;
  const make = (next: Partial<WarpMade>, live = false) => {
    const {
      style,
      bend: by,
      ...how
    } = {
      style: 'arc' as WarpStyle,
      bend: 50,
      ...made,
      ...next,
    };
    const { frame, flat } = bent;
    const aspect =
      (flat.width * frame.width) / Math.max(1, flat.height * frame.height);
    putWarp(photoId, stepId, warpStyle(style, by, { ...how, aspect }), live);
  };
  const { columns, rows } = mesh && !made ? mesh : grid;
  const regrid = (next: { columns?: number; rows?: number }) => {
    const to = { columns, rows, ...next };
    useWarpGrid.setState(to);
    // By hand from here on, bent as it is.
    putWarp(photoId, stepId, mesh && regridWarp(mesh, to.columns, to.rows));
  };
  const both = (id: string, name: string, key: 'horizontal' | 'vertical') => (
    <ValueLine
      id={id}
      name={name}
      value={Math.round(made?.[key] ?? 0)}
      unit="%"
      least={-100}
      most={100}
      both
      disabled={!made}
      toSlider={(value) => value / 100}
      fromSlider={(at) => Math.round(at * 100)}
      onChange={(next) => make({ [key]: next }, true)}
    />
  );
  return (
    <div className="grid grid-cols-1 gap-3">
      <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {t(
          'Pick a shape and how much, or drag the picture and the points on it.',
        )}
      </p>
      <Styles
        made={made}
        onPick={(style) => make({ style })}
        className="grid grid-cols-[repeat(auto-fill,minmax(4.5rem,1fr))]"
      />
      <div className="grid grid-cols-1">
        <ValueLine
          id={bend}
          name={t('Bend')}
          value={Math.round(made?.bend ?? 0)}
          unit="%"
          least={-100}
          most={100}
          both
          disabled={!made}
          toSlider={(value) => value / 100}
          fromSlider={(at) => Math.round(at * 100)}
          onChange={(next) => make({ bend: next }, true)}
        />
        {both(across, t('Across'), 'horizontal')}
        {both(down, t('Down'), 'vertical')}
      </div>
      <fieldset
        aria-label={t('Which way it bends')}
        disabled={!made}
        className={cn(
          'm-0 flex min-w-0 gap-1 border-0 p-0',
          !made && 'opacity-50',
        )}
      >
        {(
          [
            { axis: 'horizontal', name: msg('Along its width') },
            { axis: 'vertical', name: msg('Along its height') },
          ] as const
        ).map(({ axis, name }) => (
          <BarChip
            key={axis}
            data-warp-axis={axis}
            pressed={!!made && (made.axis ?? 'horizontal') === axis}
            disabled={!made}
            onClick={() => make({ axis })}
            className="min-w-0 flex-1 px-1.5"
          >
            {t(name)}
          </BarChip>
        ))}
      </fieldset>
      <fieldset
        aria-label={t('Points by hand')}
        className="m-0 grid min-w-0 grid-cols-1 gap-1 border-0 p-0"
      >
        <span aria-hidden="true" className="text-(length:--text-ui)">
          {t('Points by hand')}
        </span>
        <div className="flex min-w-0 gap-1">
          {GRIDS.map((count) => (
            <BarChip
              key={count}
              data-warp-grid={count}
              pressed={!made && columns === count && rows === count}
              onClick={() => regrid({ columns: count, rows: count })}
              className="min-w-0 flex-1 px-1.5 tabular-nums"
            >
              {`${count} × ${count}`}
            </BarChip>
          ))}
        </div>
        <div className="flex min-w-0 items-center gap-2">
          <NumberInput
            id={columnsId}
            label={t('Points across')}
            value={columns}
            min={2}
            max={MOST}
            onChange={(next) => regrid({ columns: Math.round(next) })}
            className="w-16 pointer-coarse:[&>input]:h-11"
          />
          <span aria-hidden="true">×</span>
          <NumberInput
            id={rowsId}
            label={t('Points down')}
            value={rows}
            min={2}
            max={MOST}
            onChange={(next) => regrid({ rows: Math.round(next) })}
            className="w-16 pointer-coarse:[&>input]:h-11"
          />
        </div>
      </fieldset>
      <BarChip
        data-warp-remove
        disabled={!bent.any}
        onClick={() => putWarp(photoId, stepId, null)}
        className="justify-self-start"
      >
        <RotateCcwIcon />
        {t('Take the warp off')}
      </BarChip>
    </div>
  );
}

/** A phone's row: the shapes, sliding. */
export function WarpRow({ photoId }: { photoId: string }) {
  const on = useBent(photoId);
  if (!on) return null;
  const { stepId, bent } = on;
  const { frame, flat, mesh } = bent;
  const aspect =
    (flat.width * frame.width) / Math.max(1, flat.height * frame.height);
  return (
    <Styles
      made={mesh?.made}
      onPick={(style) =>
        putWarp(photoId, stepId, warpStyle(style, 50, { aspect }))
      }
      className="flex [&>button]:w-18 [&>button]:shrink-0"
    />
  );
}

/** Perspective: nothing but its corners, and the way back. */
export function CornersOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const on = useBent(photoId);
  if (!on) return null;
  return (
    <div className="grid grid-cols-1 gap-3">
      <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {t('Drag its corners onto a wall, a page or a screen.')}
      </p>
      <BarChip
        data-corners-remove
        disabled={!on.bent.box.corners}
        onClick={() => putCorners(photoId, on.stepId, null)}
        className="justify-self-start"
      >
        <RotateCcwIcon />
        {t('Take the perspective off')}
      </BarChip>
    </div>
  );
}

/** With the values of what is selected: takes the tools that bend it, or make it 3D. */
export function BendButtons({ photo }: { photo: Photo }) {
  const t = useT();
  const pinned = takesPins(selectedThing(photo) ?? undefined);
  const fitting = [
    WARP,
    CORNERS,
    ...(pinned ? [PINS] : []),
    THREE_D,
    WALLS,
  ].flatMap((id) => {
    const tool = toolOf(id);
    return tool?.kind === 'held' && (tool.fits?.(photo.id) ?? true)
      ? [tool]
      : [];
  });
  if (!fitting.length) return null;
  return (
    <div className="grid grid-cols-2 gap-2 pt-2 pr-6 pointer-coarse:pr-11">
      {fitting.map(({ id, name }) => (
        <Button
          key={id}
          variant="outline"
          data-bend={id}
          onClick={() => pressTool(photo.id, id)}
          className="h-9 min-w-0 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
        >
          {t(name)}
        </Button>
      ))}
    </div>
  );
}
