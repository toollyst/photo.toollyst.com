'use client';

import {
  type GradientIn,
  gradientBetween,
  gradientColors,
  turnedGradient,
} from '@photo/doc';
import { ColorButton, cn, follow, type Photo, useT } from '@photo/editor';
import { gradientStops, sameData } from '@photo/engine';
import { NumberInput } from '@photo/ui-fields';
import { ArrowLeftRightIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import {
  type KeyboardEvent,
  memo,
  type PointerEvent as ReactPointerEvent,
  useRef,
} from 'react';

import {
  addColor,
  addColorAt,
  changeColor,
  pickGradientColor,
  putColors,
  takeColorAway,
  usePickedColor,
} from '../../model/tools/gradient';
import { BarTile } from '../glass';

const paintOf = (color: string) =>
  color === 'transparent' ? 'rgb(0 0 0 / 0)' : color;

/** Colors along a line as CSS, left to right: the photo's data, not a style. */
export const gradientCss = (
  colors: readonly { at: number; color: string }[],
  between = 'plain',
) => {
  const sorted = [...colors].sort((a, b) => a.at - b.at);
  const mixed =
    between === 'plain' || between === 'even' || sorted.length < 2
      ? sorted
      : gradientStops(
          sorted[0].color,
          sorted.slice(1, -1),
          sorted[sorted.length - 1].color,
          between,
        ).map((stop) => ({ at: stop.at * 100, color: stop.color }));
  return `linear-gradient(to right${between === 'even' ? ' in oklab' : ''}, ${mixed
    .map(({ at, color }) => `${paintOf(color)} ${at}%`)
    .join(', ')})`;
};

type Colors = NonNullable<ReturnType<typeof gradientColors>>;

/** The color of a gradient that is picked. */
export function PickedColor({
  photo,
  where,
}: {
  photo: Photo;
  where: GradientIn;
}) {
  const colors = gradientColors(photo, where) ?? [];
  const picked = usePickedColor(where, colors.length);
  const now = colors[picked];
  if (!now) return null;
  return <ColorOf photoId={photo.id} where={where} picked={picked} now={now} />;
}

function ColorOf({
  photoId,
  where,
  picked,
  now,
}: {
  photoId: string;
  where: GradientIn;
  picked: number;
  now: Colors[number];
}) {
  const t = useT();
  return (
    <ColorButton
      label={t('Color {number}', { number: picked + 1 })}
      value={now.color}
      alpha={where.of === 'fill' ? 'part' : true}
      place={{ stepId: where.stepId, at: now.place }}
      onChange={(color) => changeColor(photoId, where, picked, { color })}
    />
  );
}

/**
 * A gradient's colors on a strip of it: a press on the strip puts one more
 * there (by key, the button under it does), a drag moves one along, ⌫ takes it away, and the one picked has
 * its color and place under it. The ends stay at the ends.
 */
export function GradientBar({
  photo,
  where,
}: {
  photo: Photo;
  where: GradientIn;
}) {
  return (
    <Bar
      photoId={photo.id}
      where={where}
      colors={gradientColors(photo, where) ?? []}
      between={gradientBetween(photo, where)}
    />
  );
}

/** It as drawn: only for its own colors. */
const Bar = memo(function Bar({
  photoId,
  where,
  colors,
  between,
}: {
  photoId: string;
  where: GradientIn;
  colors: Colors;
  between: string;
}) {
  const t = useT();
  const strip = useRef<HTMLDivElement>(null);
  const picked = usePickedColor(where, colors.length);
  const now = colors[picked];
  if (!now) return null;
  const last = colors.length - 1;
  const end = picked === 0 || picked === last;
  const placeOf = (clientX: number) => {
    const box = strip.current?.getBoundingClientRect();
    if (!box?.width) return 0;
    const at = ((clientX - box.left) / box.width) * 100;
    return Math.round(Math.min(100, Math.max(0, at)) * 10) / 10;
  };

  /** Drags color `index` along; one put there by this press is the same undo. */
  const drag = (event: ReactPointerEvent, index: number | 'new') => {
    if (event.button !== 0) return;
    event.stopPropagation();
    let held = index === 'new' ? -1 : index;
    if (index !== 'new') pickGradientColor(where, index);
    const at = placeOf(event.clientX);
    follow(event, {
      live: true,
      of: [where.stepId],
      slop: index === 'new' ? 0 : 2,
      start: () => {
        if (index === 'new') held = addColorAt(photoId, where, at);
      },
      move: (moved) => {
        if (held <= 0 || (index !== 'new' && held === last)) return;
        changeColor(photoId, where, held, { at: placeOf(moved.clientX) });
      },
    });
  };
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (way) {
      const to = colors[index].at + way * (event.shiftKey ? 10 : 1);
      if (index > 0 && index < last) {
        changeColor(photoId, where, index, {
          at: Math.min(100, Math.max(0, to)),
        });
      }
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      takeColorAway(photoId, where, index);
    } else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <section
      aria-label={t('The gradient’s colors')}
      data-gradient={colors.length}
      className="grid grid-cols-1 gap-2"
    >
      <div
        ref={strip}
        onPointerDown={(event) => drag(event, 'new')}
        className="relative mx-2 h-7 cursor-copy touch-none rounded-md bg-checkerboard ring-1 ring-foreground/15 ring-inset pointer-coarse:h-9"
      >
        <div
          className="pointer-events-none absolute inset-0 rounded-md"
          style={{ backgroundImage: gradientCss(colors, between) }}
        />
        {colors.map(({ at, color, place }, index) => (
          <button
            key={place}
            type="button"
            aria-label={t('Color {number} at {at}%', {
              number: index + 1,
              at: Math.round(at),
            })}
            aria-pressed={index === picked}
            data-color-at={at}
            onPointerDown={(event) => drag(event, index)}
            onFocus={() => pickGradientColor(where, index)}
            onKeyDown={(event) => onKeyDown(event, index)}
            style={{ left: `${at}%` }}
            className={cn(
              'absolute inset-y-[-3px] w-4 -translate-x-1/2 touch-none cursor-ew-resize outline-none pointer-coarse:w-11 pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-px',
              index === picked ? 'z-10' : undefined,
              'group/color',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'absolute inset-y-0 left-1/2 w-3 -translate-x-1/2 rounded-[5px] border-2 border-white bg-checkerboard ring-1 ring-black/50 group-focus-visible/color:ring-3 group-focus-visible/color:ring-ring',
                index === picked && 'ring-2 ring-brand',
              )}
            >
              <span
                className="absolute inset-0 rounded-[2px]"
                style={{ background: color }}
              />
            </span>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <ColorOf photoId={photoId} where={where} picked={picked} now={now} />
        <NumberInput
          label={t('Place of color {number}', { number: picked + 1 })}
          value={now.at}
          min={0}
          max={100}
          step={1}
          unit="%"
          disabled={end}
          onChange={(at) => changeColor(photoId, where, picked, { at })}
          className="w-20 shrink-0"
        />
        <BarTile
          label={t('Add color')}
          icon={<PlusIcon className="size-4" />}
          onClick={() => addColor(photoId, where)}
          className="ml-auto size-9 shrink-0 pointer-coarse:size-11"
        />
        <BarTile
          label={t('Turn the colors round')}
          icon={<ArrowLeftRightIcon className="size-4" />}
          onClick={() => {
            putColors(photoId, where, turnedGradient(colors));
            pickGradientColor(where, last - picked);
          }}
          className="size-9 shrink-0 pointer-coarse:size-11"
        />
        <BarTile
          label={t('Remove color {number}', { number: picked + 1 })}
          icon={<Trash2Icon className="size-4" />}
          disabled={colors.length < 3}
          onClick={() => takeColorAway(photoId, where, picked)}
          className="size-9 shrink-0 pointer-coarse:size-11"
        />
      </div>
    </section>
  );
}, sameData);
