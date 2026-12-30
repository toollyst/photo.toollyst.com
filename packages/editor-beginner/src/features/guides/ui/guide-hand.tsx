'use client';

import { moveGuide, removeGuides } from '@photo/doc';
import { cn, GuideLines, type Photo, usePhotoStore, useT } from '@photo/editor';
import type { Size } from '@photo/engine';
import { IconButton } from '@photo/ui-fields';
import { Trash2Icon } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { lengthsOf, withUnit } from '../../../shared/lib/lengths';
import { LengthNumber } from '../../../shared/ui/length-number';
import { letGuideGo, useGuideInHand } from '../model/hand';

/**
 * The guides over the photo, whatever tool is in hand, and the one a hand is
 * on: where it is said beside the pointer as it goes, and set by its number
 * once it was pressed.
 */
export function Guides({ photo, frame }: { photo: Photo; frame: Size }) {
  const hand = useGuideInHand(photo.id);
  const guides = photo.layout?.guides ?? [];
  const pressed =
    hand && !hand.moving && hand.id
      ? guides.find(({ id }) => id === hand.id)
      : undefined;
  const moving = hand?.moving ? hand : null;
  const share = (at: number, of: number) => `${(at / of) * 100}%`;
  return (
    <>
      <GuideLines
        photo={photo}
        frame={frame}
        picked={pressed?.id}
        without={moving?.id}
      />
      {moving ? (
        <div
          aria-hidden="true"
          data-guide-hand
          className="pointer-events-none absolute inset-0"
        >
          {(['x', 'y'] as const).map((axis) =>
            moving.axis === axis || moving.axis === 'both' ? (
              <span
                key={axis}
                className={cn(
                  'absolute bg-brand',
                  axis === 'x'
                    ? '-inset-y-[100vh] w-px -translate-x-1/2'
                    : '-inset-x-[100vw] h-px -translate-y-1/2',
                  moving.away && 'opacity-30',
                )}
                style={
                  axis === 'x'
                    ? { left: share(moving.at.x, frame.width) }
                    : { top: share(moving.at.y, frame.height) }
                }
              />
            ) : null,
          )}
          <Said
            photo={photo}
            frame={frame}
            axis={moving.axis}
            at={moving.at}
            away={moving.away}
            taken={!!moving.id}
          />
        </div>
      ) : null}
      {hand && pressed ? (
        <GuideNumber
          key={pressed.id}
          photo={photo}
          frame={frame}
          guide={pressed}
          at={hand.at}
        />
      ) : null}
    </>
  );
}

const TAG =
  'absolute z-10 flex items-center rounded-md bg-popover text-popover-foreground shadow-md ring-1 ring-border';

/** Kept over the photo's own box, wherever the pointer is. */
const beside = ({ x, y }: { x: number; y: number }, frame: Size) => ({
  left: `clamp(0px, ${(x / frame.width) * 100}% + 10px, 100% - 10rem)`,
  top: `clamp(0px, ${(y / frame.height) * 100}% + 10px, 100% - 3rem)`,
});

/** Where what is dragged is now, in the document's unit. */
function Said({
  photo,
  frame,
  axis,
  at,
  away,
  taken,
}: {
  photo: Photo;
  frame: Size;
  axis: 'x' | 'y' | 'both';
  at: { x: number; y: number };
  away: boolean;
  taken: boolean;
}) {
  const t = useT();
  const said = (each: 'x' | 'y') => {
    // The zero is where the numbers begin: from the corner, as they are now.
    const { show, unit } = lengthsOf(photo, frame, each, {
      place: axis !== 'both',
    });
    return withUnit(show(at[each]), unit);
  };
  return (
    <span
      className={cn(
        TAG,
        'px-2 py-1 font-mono text-2xs whitespace-nowrap tabular-nums',
      )}
      style={beside(at, frame)}
    >
      {away
        ? taken
          ? t('Take it away')
          : t('No guide')
        : axis === 'both'
          ? `${said('x')}, ${said('y')}`
          : said(axis)}
    </span>
  );
}

/** A guide pressed: its place as a number, and taken away. */
function GuideNumber({
  photo,
  frame,
  guide: { id, axis, at: place },
  at,
}: {
  photo: Photo;
  frame: Size;
  guide: { id: string; axis: 'x' | 'y'; at: number };
  at: { x: number; y: number };
}) {
  const t = useT();
  const tag = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    tag.current?.querySelector('input')?.focus({ preventScroll: true });
    // Gone once anything else is pressed.
    const press = (event: PointerEvent) => {
      if (!tag.current?.contains(event.target as Node)) letGuideGo();
    };
    window.addEventListener('pointerdown', press, true);
    return () => window.removeEventListener('pointerdown', press, true);
  }, []);
  const { edit } = usePhotoStore.getState();
  return (
    <fieldset
      ref={tag}
      aria-label={t('Guide')}
      data-guide-number
      className={cn(TAG, 'm-0 min-w-0 gap-1 border-0 p-1')}
      style={beside({ ...at, [axis]: place }, frame)}
      onPointerDown={(event) => event.stopPropagation()}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' && event.key !== 'Enter') return;
        event.stopPropagation();
        letGuideGo();
      }}
    >
      <LengthNumber
        photo={photo}
        frame={frame}
        axis={axis}
        place
        label={
          axis === 'x'
            ? t('Across', undefined, 'place')
            : t('Down', undefined, 'place')
        }
        mark={axis === 'x' ? 'X' : 'Y'}
        value={place}
        min={-1e6}
        max={1e6}
        onChange={(px) => edit(photo.id, (now) => moveGuide(now, id, px))}
        className="w-24"
      />
      <IconButton
        label={t('Remove the guide')}
        onClick={() => {
          edit(photo.id, (now) => removeGuides(now, [id]));
          letGuideGo();
        }}
        icon={<Trash2Icon className="size-3.5" />}
        className="size-7 pointer-coarse:size-11"
      />
    </fieldset>
  );
}
