'use client';

import {
  dropPieces,
  finishPieces,
  formatKey,
  layerFrame,
  msg,
  type Photo,
  usePhotoStore,
  usePieces,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  AlignCenterHorizontalIcon,
  AlignCenterVerticalIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  LinkIcon,
  RotateCcwIcon,
  ScissorsIcon,
  SlidersHorizontalIcon,
  SplineIcon,
  SquareIcon,
  Trash2Icon,
} from 'lucide-react';
import { useId } from 'react';

import { useStill } from '../../../shared/lib/use-still';
import { openOptions } from '../../../shared/model/column';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { PaintColors } from '../../../shared/ui/paint-colors';
import { ValueLine } from '../../../shared/ui/px-slider';
import { canFinish } from '../model/draw';
import { LINE_WIDTH, setPathOptions, usePathOptions } from '../model/options';
import {
  type Deed,
  did,
  doWithPoints,
  lineOfPhoto,
  stepPoint,
  usePickedOf,
} from '../model/points';

const ICON = 'size-4';
const TILE = 'shrink-0 pointer-coarse:size-11';

/** Keys held alone, as the system writes them (⇧, or Shift). */
const heldLabel = (key: string) =>
  formatKey(`${key}+a`).slice(0, -1).replace(/\+$/, '');

/** What a key held says, for a hand without one: on until it is pressed again. */
function Held({
  of,
  label,
  held,
}: {
  of: 'eighths' | 'alone' | 'several';
  label: string;
  held: string;
}) {
  const on = usePathOptions((s) => s[of]);
  return (
    <BarChip
      pressed={on}
      title={heldLabel(held)}
      onClick={() => setPathOptions({ [of]: !on })}
      className="shrink-0"
    >
      {label}
    </BarChip>
  );
}

/** A line, or a shape filled with the color once it is closed. */
function Looks() {
  const t = useT();
  const look = usePathOptions((s) => s.look);
  return (
    <>
      <BarChip
        pressed={look === 'line'}
        onClick={() => setPathOptions({ look: 'line' })}
        className="shrink-0"
      >
        {t('Line')}
      </BarChip>
      <BarChip
        pressed={look === 'fill'}
        onClick={() => setPathOptions({ look: 'fill' })}
        className="shrink-0"
      >
        {t('Filled')}
      </BarChip>
    </>
  );
}

/** How thick a line is, in pixels of the photo; the narrow ones have as much of the slider as the wide. */
function Width({ photoId }: { photoId: string }) {
  const t = useT();
  const id = useId();
  const short = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    const { width, height } = photo
      ? layerFrame(photo)
      : { width: 1, height: 1 };
    return Math.min(width, height);
  });
  const { width, look } = usePathOptions();
  const most = Math.max(2, Math.round((short * LINE_WIDTH.max) / 100));
  const span = Math.log(most);
  return (
    <ValueLine
      id={id}
      name={t('Stroke width')}
      value={Math.max(1, Math.round((short * width) / 100))}
      unit="px"
      least={1}
      most={most}
      disabled={look === 'fill'}
      toSlider={(px) => Math.log(px) / span}
      fromSlider={(at) => Math.round(Math.exp(at * span))}
      onChange={(px) =>
        setPathOptions({
          width: Math.max(LINE_WIDTH.min, (100 * px) / short),
        })
      }
    />
  );
}

/** The pen's options, and the curvature tool's: what a line is drawn as, the keys as buttons, and ending it. */
export function PenOptions({
  photoId,
  handles,
}: {
  photoId: string;
  /** Its points have handles, which can be broken. */
  handles: boolean;
}) {
  const t = useT();
  const pieces = usePieces(photoId);
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex flex-wrap items-center gap-y-1.5">
        <PaintColors photoId={photoId} label={t('Line color')} />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Looks />
      </div>
      <Width photoId={photoId} />
      <div className="flex flex-wrap items-center gap-1">
        <Held of="eighths" label="45°" held="shift" />
        {handles ? (
          <Held of="alone" label={t('One handle')} held="alt" />
        ) : null}
      </div>
      <div className="flex justify-end gap-2">
        <Button
          size="sm"
          variant="ghost"
          className="pointer-coarse:h-11"
          disabled={!pieces.length}
          onClick={() => dropPieces(photoId)}
        >
          {t('Discard points')}
        </Button>
        <Button
          size="sm"
          className="pointer-coarse:h-11"
          disabled={!canFinish(photoId, pieces)}
          onClick={() => finishPieces(photoId)}
        >
          {t('Done')}
        </Button>
      </div>
    </div>
  );
}

const More = ({ photoId }: { photoId: string }) => {
  const t = useT();
  return (
    <BarTile
      label={t('Options')}
      onClick={() => openOptions(photoId)}
      icon={<SlidersHorizontalIcon className={ICON} />}
      className={TILE}
    />
  );
};

/** The same in a phone's row, the width in the sheet. */
export function PenRow({
  photoId,
  handles,
}: {
  photoId: string;
  handles: boolean;
}) {
  const t = useT();
  return (
    <>
      <More photoId={photoId} />
      <Held of="eighths" label="45°" held="shift" />
      {handles ? <Held of="alone" label={t('One handle')} held="alt" /> : null}
      <Looks />
      <PaintColors photoId={photoId} label={t('Line color')} />
    </>
  );
}

/** What of the row stays beside Done: a finger has no Escape. */
export function PenRowEnd({ photoId }: { photoId: string }) {
  const t = useT();
  const waiting = usePieces(photoId).length > 0;
  return (
    <BarTile
      label={t('Discard points')}
      disabled={!waiting}
      onClick={() => dropPieces(photoId)}
      icon={<RotateCcwIcon className={ICON} />}
      className={TILE}
    />
  );
}

const DEEDS: { deed: Deed; name: string; icon: typeof SquareIcon }[] = [
  { deed: 'smooth', name: msg('Smooth'), icon: SplineIcon },
  { deed: 'corner', name: msg('Corner'), icon: SquareIcon },
  { deed: 'cut', name: msg('Cut there'), icon: ScissorsIcon },
  { deed: 'join', name: msg('Join the ends'), icon: LinkIcon },
  {
    deed: 'level',
    name: msg('Put on one level'),
    icon: AlignCenterHorizontalIcon,
  },
  {
    deed: 'upright',
    name: msg('Put one above another'),
    icon: AlignCenterVerticalIcon,
  },
  { deed: 'delete', name: msg('Delete points'), icon: Trash2Icon },
];

/** What can be done with the points picked; one that would change nothing is off. */
function Deeds({ photo, of = DEEDS }: { photo: Photo; of?: typeof DEEDS }) {
  const t = useT();
  // As it was while a point is dragged: what they would do is worked out anew after.
  const line = lineOfPhoto(useStill(photo));
  const picked = usePickedOf(line);
  return (
    <>
      {of.map(({ deed, name, icon: Icon }) => (
        <BarTile
          key={deed}
          data-point-deed={deed}
          label={t(name)}
          disabled={!line || !picked.length || !did(line.path, picked, deed)}
          onClick={() => doWithPoints(photo.id, deed)}
          icon={<Icon className={ICON} />}
          className={TILE}
        />
      ))}
    </>
  );
}

const isDelete = ({ deed }: { deed: Deed }) => deed === 'delete';
const DELETE = DEEDS.filter(isDelete);
const OTHERS = DEEDS.filter((each) => !isDelete(each));

/** From one point to the next. */
function Steps({ photoId }: { photoId: string }) {
  const t = useT();
  return (
    <>
      <BarTile
        label={t('Point before')}
        shortcut=","
        onClick={() => stepPoint(photoId, -1)}
        icon={<ChevronLeftIcon className={ICON} />}
        className={TILE}
      />
      <BarTile
        label={t('Next point')}
        shortcut="."
        onClick={() => stepPoint(photoId, 1)}
        icon={<ChevronRightIcon className={ICON} />}
        className={TILE}
      />
    </>
  );
}

function Keys() {
  const t = useT();
  return (
    <>
      <Held of="several" label={t('Pick several')} held="shift" />
      <Held of="alone" label={t('One handle')} held="alt" />
      <Held of="eighths" label="45°" held="shift" />
    </>
  );
}

/** The options of editing points. */
export function PointsOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Editing photo={photo} /> : null;
}

function Editing({ photo }: { photo: Photo }) {
  const t = useT();
  const picked = usePickedOf(lineOfPhoto(useStill(photo))).length;
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="flex items-center justify-between gap-2">
        <p className="m-0 min-w-0 text-xs text-muted-foreground tabular-nums [overflow-wrap:anywhere]">
          {picked
            ? t('{count} picked', { count: picked })
            : t('Press a point, or drag round several')}
        </p>
        <div className="flex shrink-0 gap-1">
          <Steps photoId={photo.id} />
        </div>
      </div>
      <div
        role="toolbar"
        aria-label={t('The points picked')}
        className="flex flex-wrap gap-1"
      >
        <Deeds photo={photo} />
      </div>
      <div className="flex flex-wrap items-center gap-1">
        <Keys />
      </div>
    </div>
  );
}

/** The same in a phone's row. */
export function PointsRow({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? (
    <>
      <Deeds photo={photo} of={OTHERS} />
      <Steps photoId={photoId} />
      <Keys />
    </>
  ) : null;
}

/** What of the row stays beside Done: a finger has no ⌫. */
export function PointsRowEnd({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Deeds photo={photo} of={DELETE} /> : null;
}
