'use client';

import { holdsPhotos, ownValue, RAW_TOOL } from '@photo/doc';
import {
  cn,
  follow,
  type Photo,
  RESET_ROOM,
  usePhotoStore,
  useT,
} from '@photo/editor';
import {
  fromSkin,
  type LevelCounts,
  type MeanColor,
  type NumberProp,
} from '@photo/engine';
import { IconButton } from '@photo/ui-fields';
import { memo, type PointerEvent, useMemo, useRef, useState } from 'react';

import { type Channel, isEmpty, lostIn } from '../../../shared/lib/histogram';
import { type Notation, saidIn } from '../../../shared/lib/said-color';
import { useSeen } from '../../../shared/lib/use/use-seen';
import {
  type End,
  toggleClipping,
  useClipping,
} from '../../../shared/model/stage/clipping';
import {
  useColorUnder,
  useReadUnder,
} from '../../../shared/model/stage/color-under';
import {
  countedStep,
  useBlankBottom,
} from '../../../shared/model/stage/counted-picture';
import { useCounted } from '../../../shared/model/stage/counting';
import {
  SCOPE_TALL,
  type ScopeView,
  useScopeLook,
} from '../../../shared/model/stage/scope-look';
import { useSelectedWithin } from '../../../shared/model/stage/selected-within';
import { ColorHistogram, inkOf } from '../../../shared/ui/color/histogram';
import { type DevelopRow, developGroups, specOf, startOf } from '../lib/groups';
import { setValue } from '../model/change';
import { useRawWait } from '../model/raw-wait';
import { Scope } from './scope';
import { ScopeMenu } from './scope-menu';

/**
 * The value each part of the histogram moves, by where the part ends
 * across it. Lightroom's five; where exactly they part there isn't said
 * anywhere we could read, so these places are ours.
 */
const ZONES = [
  { key: 'blacks', until: 0.1 },
  { key: 'shadows', until: 0.3 },
  { key: 'exposure', until: 0.7 },
  { key: 'highlights', until: 0.9 },
  { key: 'whites', until: 1 },
] as const;
type ZoneKey = (typeof ZONES)[number]['key'];

/** Moved less than this, in px, the pointer only passed over it. */
const SLOP = 4;

const rowOf = (key: ZoneKey, raw: boolean): DevelopRow | undefined =>
  developGroups(raw)
    .find(({ id }) => id === 'light')
    ?.rows.find((row) => row.key === key);

/** Where a pointer is across the box, 0–1. */
const across = (event: PointerEvent<HTMLElement>) => {
  const { left, width } = event.currentTarget.getBoundingClientRect();
  return { at: (event.clientX - left) / width, width };
};

/**
 * The parts of the histogram that drag the photo's light: a mouse's and a
 * pen's. A finger has the same values in the sliders right under it, and
 * scrolls here; so do the keys.
 */
const Zones = memo(function Zones({ photoId }: { photoId: string }) {
  const t = useT();
  const { raw, linear, waiting } = useRawWait(photoId);
  const [over, setOver] = useState<ZoneKey | null>(null);
  const [dragged, setDragged] = useState<ZoneKey | null>(null);
  const key = dragged ?? over;
  const index = ZONES.findIndex((zone) => zone.key === key);
  const row = key && rowOf(key, raw);
  const spec = row && specOf(row);
  const waits = (each: DevelopRow) => !!waiting && each.toolId === RAW_TOOL;

  const zoneAt = (event: PointerEvent<HTMLElement>) => {
    const { at } = across(event);
    return ZONES.find(({ until }) => at < until)?.key ?? 'whites';
  };

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || event.pointerType === 'touch') return;
    const zone = zoneAt(event);
    const row = rowOf(zone, raw);
    const spec = row && (specOf(row) as NumberProp | null);
    if (!row || !spec || waits(row)) return;
    event.preventDefault();
    const { width } = across(event);
    const { clientX } = event;
    const now = usePhotoStore.getState().photos[photoId];
    const from = Number(
      (now && ownValue(now, row.toolId, row.key)) ?? startOf(row),
    );
    const step = spec.step ?? 1;
    // The whole width is the whole slider.
    const range = (spec.sliderMax ?? spec.max) - (spec.sliderMin ?? spec.min);
    setDragged(zone);
    follow(event, {
      live: true,
      of: [],
      slop: SLOP,
      move: (moved) => {
        const to = from + ((moved.clientX - clientX) / width) * range;
        const whole = Number((Math.round(to / step) * step).toFixed(4));
        setValue(
          photoId,
          row,
          Math.min(spec.max, Math.max(spec.min, whole)),
          linear,
        );
      },
      end: () => setDragged(null),
    });
  };

  const from = index > 0 ? ZONES[index - 1].until : 0;
  return (
    <div
      aria-hidden="true"
      data-histogram-zones
      className="absolute inset-0 cursor-ew-resize touch-pan-y pointer-coarse:cursor-auto"
      onPointerDown={onPointerDown}
      onPointerMove={(event) => {
        if (event.pointerType !== 'touch') setOver(zoneAt(event));
      }}
      onPointerLeave={() => setOver(null)}
    >
      {row && spec ? (
        <>
          <span
            data-zone={key}
            style={{
              left: `${from * 100}%`,
              right: `${(1 - ZONES[index].until) * 100}%`,
            }}
            className="absolute inset-y-0 bg-foreground/10"
          />
          <span className="absolute inset-x-7 top-0.5 flex justify-center">
            <span className="rounded-md bg-background/70 px-1.5 text-2xs leading-4 whitespace-nowrap text-foreground tabular-nums">
              {waits(row) && waiting === 'reading'
                ? t('Reading the camera’s data…')
                : t(spec.label)}
            </span>
          </span>
        </>
      ) : null}
    </div>
  );
});

/** How much is lost at an end, as it is said; never as none when there is some. */
function percentOf(counts: LevelCounts, end: End): string {
  const share = (counts[end] / counts.shown) * 100;
  return share < 0.1 && lostIn(counts, end).length
    ? '<0.1'
    : String(Math.round(share * 10) / 10);
}

/**
 * One upper corner: whether that end of the tones is lost, in which
 * channels (`lost`, by name), and the mark over the photo turned on and
 * off. `percent`: null while nothing is counted. Most counts change neither.
 */
const Corner = memo(function Corner({
  end,
  lost,
  percent,
  className,
}: {
  end: End;
  lost: string;
  percent: string | null;
  className?: string;
}) {
  const t = useT();
  const on = useClipping((s) => s[end]);
  const what = end === 'shadows' ? t('Lost shadows') : t('Lost highlights');
  const counted = percent !== null;
  return (
    <IconButton
      label={counted ? t('{name}: {percent}%', { name: what, percent }) : what}
      size="icon-xs"
      aria-pressed={on}
      // Not `disabled`: it keeps the focus while another photo comes.
      aria-disabled={!counted}
      data-clipping={end}
      data-lost={lost}
      onClick={() => counted && toggleClipping(end)}
      className={cn(
        'absolute top-0 size-5 rounded-md aria-disabled:opacity-50 pointer-coarse:size-11',
        'aria-pressed:ring-1 aria-pressed:ring-foreground aria-pressed:ring-inset',
        className,
      )}
      icon={
        <svg
          aria-hidden="true"
          viewBox="0 0 10 10"
          className="size-2.5!"
          style={{
            color: lost ? inkOf(lost.split(' ') as Channel[]) : undefined,
          }}
        >
          <path
            d="M5 1.5 9 8.5H1Z"
            fill={lost ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeLinejoin="round"
          />
        </svg>
      }
    />
  );
});

const NOTE =
  'pointer-events-none absolute rounded-md bg-background/80 px-1.5 text-2xs leading-4 whitespace-nowrap text-foreground tabular-nums';

/** Where it is said, clear of what each of them shows most. */
const SAID_AT: Readonly<Record<ScopeView, string>> = {
  histogram: 'bottom-0.5 left-1/2 flex -translate-x-1/2 gap-2',
  // Beside the round.
  vectorscope: 'bottom-0.5 left-0.5 grid',
  waveform: 'top-0.5 left-1/2 flex -translate-x-1/2 gap-2',
  parade: 'top-0.5 left-1/2 flex -translate-x-1/2 gap-2',
};

/** The color under the mouse, in numbers. */
function Said({
  color,
  notation,
  view,
}: {
  color: MeanColor;
  notation: Notation;
  view: ScopeView;
}) {
  return (
    <span
      aria-hidden="true"
      data-color-under
      className={cn(NOTE, SAID_AT[view])}
    >
      {saidIn(notation, color).map(([letter, value]) => (
        <span key={letter} className={letter ? 'min-w-9' : undefined}>
          {letter ? (
            <span className="text-muted-foreground">{letter} </span>
          ) : null}
          {value}
        </span>
      ))}
    </span>
  );
}

const meanOf = (bins: Uint32Array, shown: number) =>
  bins.reduce((sum, count, level) => sum + count * level, 0) / shown;

/** That only what is selected is counted, and how far its color is from the line all skin is near, where it is like skin at all. */
function Selected({ counts }: { counts: LevelCounts }) {
  const t = useT();
  const { red, green, blue, shown } = counts;
  const far = shown
    ? fromSkin(meanOf(red, shown), meanOf(green, shown), meanOf(blue, shown))
    : null;
  const degrees = far === null ? null : Math.round(far) || 0;
  return (
    <span
      data-scope-selected={degrees ?? ''}
      className={cn(NOTE, 'top-0.5 left-1/2 -translate-x-1/2')}
    >
      {degrees === null || Math.abs(degrees) > SKIN_LIKE
        ? t('Selection only')
        : degrees === 0
          ? t('Selection only · on the skin line')
          : degrees < 0
            ? t('Selection only · {degrees}° redder than skin', {
                degrees: -degrees,
              })
            : t('Selection only · {degrees}° yellower than skin', { degrees })}
    </span>
  );
}
/** Further than this from skin, in degrees, it is something else. */
const SKIN_LIKE = 45;

/**
 * The photo's levels over its values, on dark in either theme, as every
 * photo editor has it: what is lost shows white there. It follows a value
 * being dragged; a part of it dragged moves the light it is of; its upper
 * corners say what is lost and mark it on the photo. What is counted is
 * the photo's own picture; on a canvas with no photo under it, all of it,
 * and then nothing here is dragged: the values would only move the canvas.
 * With a selection, only what is in it. In the place of the levels it shows
 * a scope of them when one is picked (`ScopeMenu`), and the color under the
 * mouse in numbers.
 */
export const PhotoHistogram = memo(
  function PhotoHistogram({ photo }: { photo: Photo }) {
    const t = useT();
    const box = useRef<HTMLDivElement>(null);
    const seen = useSeen(box);
    const blank = useBlankBottom(photo.id, holdsPhotos(photo), seen);
    const { view, near, notation } = useScopeLook();
    const step = countedStep(photo, blank);
    const ask = useMemo(
      () => (view === 'histogram' ? null : { kind: view, near }),
      [view, near],
    );
    const within = useSelectedWithin(photo, seen);
    const counted = useCounted(photo.id, step, {
      on: seen,
      scope: ask,
      within,
    });
    const levels = counted?.levels ?? null;
    const counts =
      levels &&
      blank !== null &&
      // All of what is selected may be one color: that is what it says.
      (within || !isEmpty(levels, blank))
        ? levels
        : null;
    useReadUnder(photo.id, step, seen);
    const under = useColorUnder(({ now }) =>
      now?.photoId === photo.id ? now : null,
    );
    // What was drawn is of the one asked for now, or it is not shown.
    const scope = ask && counted?.scope?.kind === ask ? counted.scope : null;
    return (
      <section aria-label={t('Histogram')} className={RESET_ROOM}>
        <div
          ref={box}
          data-photo-histogram
          data-scope-shown={view}
          data-within={within ? '' : undefined}
          style={{ height: `${SCOPE_TALL[view]}rem` }}
          className="dark relative overflow-hidden rounded-lg border bg-background text-foreground"
        >
          {ask ? (
            <Scope
              picture={(counts && scope?.picture) ?? null}
              kind={ask}
              under={under && { color: under.color, across: under.place.x }}
            />
          ) : counts ? (
            <ColorHistogram channels={counts} shown={counts.shown} />
          ) : null}
          {!ask && counts && !blank ? <Zones photoId={photo.id} /> : null}
          {under ? (
            <Said color={under.color} notation={notation} view={view} />
          ) : null}
          {!under && within && counts ? <Selected counts={counts} /> : null}
          <ScopeMenu />
          {(ask ? [] : (['shadows', 'highlights'] as const)).map((end) => (
            <Corner
              key={end}
              end={end}
              lost={counts ? lostIn(counts, end).join(' ') : ''}
              percent={counts && percentOf(counts, end)}
              className={end === 'shadows' ? 'left-0' : 'right-0'}
            />
          ))}
        </div>
      </section>
    );
  },
  // A value moved is the same steps: only its picture is another, and that
  // is heard of where it is counted.
  (a, b) =>
    a.photo.id === b.photo.id &&
    a.photo.area === b.photo.area &&
    holdsPhotos(a.photo) === holdsPhotos(b.photo) &&
    [true, false].every(
      (blank) => countedStep(a.photo, blank) === countedStep(b.photo, blank),
    ),
);
