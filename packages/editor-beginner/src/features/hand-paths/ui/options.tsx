'use client';

import { type Photo, usePhotoStore, useT } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { SlidersHorizontalIcon } from 'lucide-react';
import { useId } from 'react';

import { useFrame } from '../../../shared/lib/use-frame';
import { openOptions } from '../../../shared/model/column';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { PaintColors } from '../../../shared/ui/paint-colors';
import { LineWidth, LookChips } from '../../../shared/ui/path-look';
import { BrushSizeLine, BrushSizeRow } from '../../../shared/ui/px-brush-size';
import { ValueLine } from '../../../shared/ui/px-slider';
import { eraserOn } from '../model/run';
import {
  ERASER_WAYS,
  PATH_ERASER,
  PENCIL,
  PENCIL_WAYS,
  setHandPaths,
  useHandPaths,
  type WayOf,
} from '../model/ways';

/** The ways of a tool side by side. */
function Ways<W extends string>({
  ways,
  now,
  onPick,
}: {
  ways: readonly WayOf<W>[];
  now: W;
  onPick: (way: W) => void;
}) {
  const t = useT();
  return ways.map(({ way, name, icon: Icon }) => (
    <BarChip
      key={way}
      data-way={way}
      pressed={way === now}
      onClick={() => onPick(way)}
      className="shrink-0"
    >
      <Icon className="size-4" />
      {t(name)}
    </BarChip>
  ));
}

const PencilWays = () => (
  <Ways
    ways={PENCIL_WAYS}
    now={useHandPaths((s) => s.pencil)}
    onPick={(pencil) => setHandPaths({ pencil })}
  />
);

const EraserWays = () => (
  <Ways
    ways={ERASER_WAYS}
    now={useHandPaths((s) => s.eraser)}
    onPick={(eraser) => setHandPaths({ eraser })}
  />
);

const Says = ({ children }: { children: string }) => (
  <p className="m-0 min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
    {children}
  </p>
);

function Smoothness() {
  const t = useT();
  const id = useId();
  const smooth = useHandPaths((s) => s.smooth);
  return (
    <ValueLine
      id={id}
      name={t('Smoothness')}
      value={smooth}
      least={0}
      most={100}
      toSlider={(value) => value / 100}
      fromSlider={(at) => Math.round(at * 100)}
      onChange={(next) => setHandPaths({ smooth: next })}
    />
  );
}

/** How far an edge draws the line, in pixels of the photo. */
function Reach({ short }: { short: number }) {
  const t = useT();
  const id = useId();
  const reach = useHandPaths((s) => s.reach);
  const most = Math.max(2, Math.round(short / 10));
  const span = Math.log(most);
  return (
    <ValueLine
      id={id}
      name={t('Edge reach')}
      value={Math.max(1, Math.round((short * reach) / 100))}
      unit="px"
      least={1}
      most={most}
      toSlider={(px) => Math.log(px) / span}
      fromSlider={(at) => Math.round(Math.exp(at * span))}
      onChange={(px) => setHandPaths({ reach: (100 * px) / short })}
    />
  );
}

function Merges() {
  const t = useT();
  const id = useId();
  const merge = useHandPaths((s) => s.merge);
  return (
    <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
      <label
        htmlFor={id}
        className="flex-1 text-(length:--text-ui) whitespace-nowrap"
      >
        {t('Join what it touches')}
      </label>
      <Switch
        id={id}
        checked={merge}
        onCheckedChange={(on) => setHandPaths({ merge: on })}
      />
    </div>
  );
}

/** The pencil's options: what a line becomes, its color, and what is that way's own. */
export function PencilOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const way = useHandPaths((s) => s.pencil);
  const says = PENCIL_WAYS.find((each) => each.way === way)?.says ?? '';
  return (
    <div className="grid grid-cols-1 gap-3">
      <div
        role="toolbar"
        aria-label={t('What a line becomes')}
        className="flex flex-wrap gap-1"
      >
        <PencilWays />
      </div>
      <Says>{t(says)}</Says>
      <div className="flex flex-wrap items-center gap-y-1.5">
        <PaintColors photoId={photoId} label={t('Line color')} />
      </div>
      {way === 'blob' ? (
        <>
          <BrushSizeLine frame={frame} tool={PENCIL} />
          <Merges />
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-1">
            <LookChips />
          </div>
          <LineWidth photoId={photoId} />
        </>
      )}
      {way === 'edge' ? (
        <Reach short={Math.min(frame.width, frame.height)} />
      ) : null}
      {way === 'line' || way === 'blob' ? <Smoothness /> : null}
    </div>
  );
}

const More = ({ photoId }: { photoId: string }) => {
  const t = useT();
  return (
    <BarTile
      label={t('Options')}
      onClick={() => openOptions(photoId)}
      icon={<SlidersHorizontalIcon className="size-4" />}
      className="shrink-0 pointer-coarse:size-11"
    />
  );
};

/** The same in a phone's row, the numbers in the sheet. */
export function PencilRow({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <>
      <PencilWays />
      <PaintColors photoId={photoId} label={t('Line color')} />
    </>
  );
}

/** What the eraser works on, and whether it is that alone. */
function On({ photo }: { photo: Photo }) {
  const t = useT();
  return (
    <Says>
      {eraserOn(photo)
        ? t('On what is selected alone.')
        : t('On every shape and line that shows.')}
    </Says>
  );
}

/** The path eraser's options: what it works on, what it does there, and its size. */
export function EraserOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const way = useHandPaths((s) => s.eraser);
  const says = ERASER_WAYS.find((each) => each.way === way)?.says ?? '';
  return (
    <div className="grid grid-cols-1 gap-3">
      {photo ? <On photo={photo} /> : null}
      <div
        role="toolbar"
        aria-label={t('What it does')}
        className="flex flex-wrap gap-1"
      >
        <EraserWays />
      </div>
      <Says>{t(says)}</Says>
      <BrushSizeLine frame={frame} tool={PATH_ERASER} />
    </div>
  );
}

/** The same in a phone's row. */
export function EraserRow({ photoId }: { photoId: string }) {
  const frame = useFrame(photoId);
  return (
    <>
      <EraserWays />
      <span className="flex w-40 shrink-0">
        <BrushSizeRow frame={frame} tool={PATH_ERASER} />
      </span>
    </>
  );
}

export const HandRowEnd = More;
