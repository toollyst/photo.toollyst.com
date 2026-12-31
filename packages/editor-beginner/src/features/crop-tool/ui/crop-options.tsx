'use client';

import {
  turnEdges as edgesOf,
  isFramed,
  type TurnEdges,
  turnOf,
} from '@photo/doc';
import {
  BRUSH_KEYS,
  cn,
  msg,
  type Photo,
  useIsPhone,
  useKeyLabels,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Spinner } from '@photo/ui/components/spinner';
import {
  ArrowLeftRightIcon,
  EllipsisIcon,
  FlipVertical2Icon,
  PencilLineIcon,
  RotateCcwIcon,
  WandSparklesIcon,
} from 'lucide-react';

import { type Ratio, ratioFrom, ratioText } from '../../../shared/lib/ratios';
import { holdAngle, useFraming } from '../../../shared/model/framing';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { PaperChips, RatioFields } from '../../../shared/ui/ratio-fields';
import { Ruler } from '../../../shared/ui/stage/ruler';
import { GUIDES, type Guide, guidePath, leans, wayOf } from '../lib/guides';
import {
  drawLevel,
  levelItself,
  putAngle,
  putAspect,
  putEdges,
  showMore,
  startOver,
  turn,
  turnShape,
  useCropHand,
  useCropped,
} from '../model/crop';
import {
  CROP_KEYS,
  GUIDE_NAMES,
  nextWay,
  setGuide,
  useGuide,
} from '../model/guide';

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/** `w:h` in its smallest whole numbers. */
function smallest(width: number, height: number) {
  const by = gcd(Math.round(width), Math.round(height)) || 1;
  return `${Math.round(width) / by}:${Math.round(height) / by}`;
}

/** `4:5` as a number: width over height. */
const ratioOf = (ratio: string) => {
  const [width, height] = ratio.split(':').map(Number);
  return width / height;
};

/** A ratio's shape, as large as fits 22 × 22 px. */
const fitIn = (ratio: number) =>
  ratio >= 1
    ? { width: 22, height: Math.max(8, 22 / ratio) }
    : { width: Math.max(8, 22 * ratio), height: 22 };

const BUTTON =
  'flex size-[52px] shrink-0 flex-col items-center justify-center gap-1.5 rounded-xl max-sm:h-12 max-sm:gap-1 text-2xs whitespace-nowrap text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none';

const signedDegrees = (value: number) =>
  `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)}°`;

/** Shapes photos have, besides the ones that are drawn. */
const SHAPES = ['3:2', '4:3', '5:4'] as const;

const EDGES: readonly { id: TurnEdges; name: string }[] = [
  { id: 'crop', name: msg('Cut off') },
  { id: 'expand', name: msg('Keep') },
  { id: 'fill', name: msg('Fill in') },
];

/**
 * Crop's options: each ratio as its own shape, a quarter turn and a mirror,
 * straightening on a ruler, by the photo's own horizon or a line drawn on
 * it, and starting over; behind a press, more shapes and what to compose
 * by. The frame is on the photo. In the column those come under the rest;
 * in a phone's sheet they take its place, as tall as it.
 */
export function CropOptions({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  return photo ? <Options photo={photo} /> : null;
}

function Options({ photo }: { photo: Photo }) {
  const phone = useIsPhone();
  const more = useCropHand((s) => s.more);
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-2.5 max-sm:gap-1">
        <div className="relative">
          <div
            inert={phone && more}
            className={cn(
              'grid grid-cols-1 gap-2.5 max-sm:gap-1',
              phone && more && 'invisible',
            )}
          >
            <Shapes photo={photo} />
            <span
              aria-hidden="true"
              className="h-px bg-foreground/15 @xs:hidden"
            />
            <Turning photo={photo} />
          </div>
          {phone && more ? (
            <div className="absolute inset-0 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
              <More photo={photo} />
            </div>
          ) : null}
        </div>
        <Level photo={photo} />
        {phone ? null : <Edges photo={photo} keepsRoom />}
        {!phone && more ? <More photo={photo} /> : null}
      </div>
    </div>
  );
}

/** The six shapes most photos are cropped to. */
function Shapes({ photo }: { photo: Photo }) {
  const t = useT();
  const { frame } = useCropped(photo);
  const { aspect } = frame;
  const { rotate } = turnOf(photo);
  // The photo's own shape, as it is turned.
  const [width, height] =
    rotate % 180
      ? [photo.source.height, photo.source.width]
      : [photo.source.width, photo.source.height];
  const original = smallest(width, height);
  const ratios = [
    { id: 'free', name: msg('Free'), shape: width / height },
    { id: original, name: msg('Original'), shape: width / height },
    { id: '1:1', name: msg('Square'), shape: 1 },
    { id: '4:5', name: '4:5', shape: 4 / 5 },
    { id: '9:16', name: '9:16', shape: 9 / 16 },
    { id: '16:9', name: '16:9', shape: 16 / 9 },
  ].filter(
    // A square or 4:5 photo's Original is that ratio already.
    (_, index, all) =>
      index !== 1 || !all.slice(2).some((each) => each.id === original),
  );
  return (
    <div
      role="toolbar"
      aria-label={t('Shape')}
      className="grid grid-cols-3 justify-items-center gap-y-0.5 @xs:grid-cols-6"
    >
      {ratios.map(({ id, name, shape }) => {
        const on = aspect === id;
        return (
          <button
            key={id}
            type="button"
            aria-pressed={on}
            onClick={() => !on && putAspect(photo.id, id)}
            className={cn(BUTTON, on && 'text-foreground')}
          >
            <span
              aria-hidden="true"
              className="grid size-[22px] place-items-center"
            >
              <span
                className={cn(
                  'rounded-xs border-[1.5px] border-current',
                  id === 'free' && 'border-dashed',
                  on && 'bg-foreground/15',
                )}
                style={fitIn(id === 'free' ? shape : ratioOf(id))}
              />
            </span>
            {t(name)}
          </button>
        );
      })}
    </div>
  );
}

/** A quarter turn, a mirror, and the ruler it is straightened by. */
function Turning({ photo }: { photo: Photo }) {
  const t = useT();
  const { flipH, flipV, angle: put } = turnOf(photo);
  const held = useFraming((s) => (s.photoId === photo.id ? s.angle : null));
  const angle = held ?? put;
  return (
    <div className="flex flex-wrap items-center justify-center gap-y-2.5 @xs:flex-nowrap">
      <button
        type="button"
        title={t('Rotate left 90°')}
        onClick={() => turn(photo.id, 'left')}
        className={BUTTON}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="7.5" y="10" width="11" height="11" rx="2" />
          <path d="M15.5 6.5A7 7 0 0 0 5 9.2" />
          <path d="M3.6 6.9l1.4 2.4 2.5-1.2" />
        </svg>
        {t('Rotate')}
      </button>
      <button
        type="button"
        title={t('Flip horizontally')}
        // Mirrored: a mirror each way is the photo upside down, not one.
        aria-pressed={flipH !== flipV}
        onClick={() => turn(photo.id, 'flip-horizontal')}
        className={cn(BUTTON, 'aria-pressed:text-foreground')}
      >
        <svg
          width="22"
          height="22"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 3v2.5M12 9v2.5M12 15v2.5M12 21v-0.5" />
          <path d="M9 7L3.5 18H9z" />
          <path d="M15 7l5.5 11H15z" fill="currentColor" fillOpacity="0.35" />
        </svg>
        {t('Flip')}
      </button>
      <Ruler
        name={t('Straighten')}
        valueText={signedDegrees(angle)}
        widest={signedDegrees(-44.88)}
        value={angle}
        min={-45}
        max={45}
        scale={8}
        ticks={[1, 5]}
        step={0.1}
        onChange={(next, by) =>
          putAngle(photo.id, next, by === 'keys' ? 'straighten' : undefined)
        }
        onHold={holdAngle}
        className="w-full min-w-0 @xs:ml-3 @xs:w-auto @xs:flex-1"
      />
    </div>
  );
}

/** Level at a press, a line to draw, the shape on its side, starting over, and the rest. */
function Level({ photo }: { photo: Photo }) {
  const t = useT();
  const keyOf = useKeyLabels();
  const finding = useCropHand((s) => s.finding === photo.id);
  const drawing = useCropHand((s) => s.drawing);
  const more = useCropHand((s) => s.more);
  const { frame, shown, size } = useCropped(photo);
  const square =
    frame.aspect === '1:1' ||
    Math.round(shown.width * size.width) ===
      Math.round(shown.height * size.height);
  return (
    <div className="flex items-center justify-between gap-0.5">
      <BarChip
        disabled={finding}
        onClick={() => void levelItself(photo.id)}
        className="px-2"
      >
        {/* One as large as the other: the words stay. */}
        {finding ? <Spinner className="size-4" /> : <WandSparklesIcon />}
        {t('Auto level')}
      </BarChip>
      <BarTile
        label={t('Draw a line that should be level')}
        pressed={drawing}
        onClick={() => drawLevel(!drawing)}
        icon={<PencilLineIcon className="size-4" />}
        className="pointer-coarse:size-11"
      />
      <BarTile
        label={t('Turn the shape on its side')}
        shortcut={keyOf(BRUSH_KEYS.swap.id)}
        disabled={square}
        onClick={() => turnShape(photo.id)}
        icon={<ArrowLeftRightIcon className="size-4" />}
        className="pointer-coarse:size-11"
      />
      <BarTile
        label={t('Start over', undefined, 'crop')}
        disabled={!isFramed(photo)}
        onClick={() => startOver(photo.id)}
        icon={<RotateCcwIcon className="size-4" />}
        className="pointer-coarse:size-11"
      />
      <BarTile
        label={t('More shapes and guides')}
        pressed={more}
        aria-expanded={more}
        onClick={() => showMore(!more)}
        icon={<EllipsisIcon className="size-4" />}
        className="pointer-coarse:size-11"
      />
    </div>
  );
}

/** What fills the corners a straightened photo leaves; there is nothing to choose while it is level. */
function Edges({ photo, keepsRoom }: { photo: Photo; keepsRoom?: boolean }) {
  const t = useT();
  const held = useFraming((s) => (s.photoId === photo.id ? s.angle : null));
  const level = !(held ?? turnOf(photo).angle);
  const edges = edgesOf(photo);
  if (level && !keepsRoom) return null;
  return (
    <div
      role="toolbar"
      aria-label={t('Empty corners')}
      className={cn(
        'flex flex-wrap items-center gap-x-1',
        level && 'invisible',
      )}
    >
      <span className="mr-auto text-xs whitespace-nowrap text-muted-foreground">
        {t('Empty corners')}
      </span>
      {EDGES.map(({ id, name }) => (
        <BarChip
          key={id}
          pressed={edges === id}
          onClick={() => edges !== id && putEdges(photo.id, id)}
          className="px-2"
        >
          {t(name)}
        </BarChip>
      ))}
    </div>
  );
}

function More({ photo }: { photo: Photo }) {
  const t = useT();
  const phone = useIsPhone();
  const { frame, shown, size } = useCropped(photo);
  const set = ratioFrom(frame.aspect);
  // The frame's own shape in pixels, where no ratio holds.
  const now: Ratio = set ?? {
    width: Math.round(shown.width * size.width),
    height: Math.round(shown.height * size.height),
  };
  const put = (ratio: Ratio) => putAspect(photo.id, ratioText(ratio));
  return (
    <div className="grid grid-cols-1 gap-2.5 max-sm:gap-0">
      <div
        role="toolbar"
        aria-label={t('More shapes')}
        className="flex flex-wrap items-center gap-1 max-sm:gap-0.5"
      >
        {SHAPES.map((id) => {
          // The way the frame lies.
          const [width, height] = id.split(':').map(Number);
          const like =
            now.width >= now.height
              ? { width, height }
              : { width: height, height: width };
          const on = !!set && ratioText(set) === ratioText(like);
          return (
            <BarChip
              key={id}
              pressed={on}
              onClick={() => !on && put(like)}
              className="px-2 pointer-coarse:min-w-11"
            >
              {id}
            </BarChip>
          );
        })}
        <PaperChips ratio={set} like={now} onPick={put} />
      </div>
      {/* On a phone what is typed is the last seen of them, half of it, so it is known to go on. */}
      {phone ? <GuideChoice /> : null}
      <RatioFields ratio={now} onChange={put} swaps={false} />
      {phone ? <Edges photo={photo} /> : <GuideChoice />}
    </div>
  );
}

/**
 * What the crop is composed by, each as it looks; one that leans one way is
 * turned by its button, or pressed again: a phone's line has no room for
 * that button.
 */
function GuideChoice() {
  const t = useT();
  const keyOf = useKeyLabels();
  const phone = useIsPhone();
  const { guide, way } = useGuide();
  return (
    <div
      role="toolbar"
      aria-label={t('Composition guide')}
      className="flex flex-wrap items-center gap-0.5"
    >
      {GUIDES.map((id) => (
        <BarTile
          key={id}
          label={
            guide === id && leans(id)
              ? t('{name}, press again to turn it', {
                  name: t(GUIDE_NAMES[id]),
                })
              : t(GUIDE_NAMES[id])
          }
          pressed={guide === id}
          onClick={() =>
            guide === id && leans(id) ? nextWay() : setGuide({ guide: id })
          }
          icon={<GuideIcon guide={id} way={guide === id ? way : 0} />}
          className="pointer-coarse:size-11"
        />
      ))}
      {phone ? null : (
        <BarTile
          label={t('Turn the guide')}
          shortcut={keyOf(CROP_KEYS.way.id)}
          disabled={!leans(guide)}
          onClick={nextWay}
          icon={<FlipVertical2Icon className="size-4" />}
          className="pointer-coarse:size-11"
        />
      )}
    </div>
  );
}

/** A guide in a frame three wide and two high. */
const GuideIcon = ({ guide, way }: { guide: Guide; way: number }) => (
  <svg
    aria-hidden="true"
    viewBox="0 0 18 12"
    className="h-3 w-[18px] fill-none stroke-current"
  >
    <rect x="0.5" y="0.5" width="17" height="11" rx="1" />
    <g transform="scale(18 12)">
      <path
        d={guidePath(guide, 1.5)}
        transform={wayOf(guide, way)}
        className="[vector-effect:non-scaling-stroke] [stroke-width:0.75]"
      />
    </g>
  </svg>
);
