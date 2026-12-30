'use client';

import {
  allGuides,
  guideAngle,
  guidePlace,
  moveGuide,
  type PlacedGuide,
  type PlacedSlant,
  removeGuides,
  setGuide,
} from '@photo/doc';
import {
  cn,
  GuideLines,
  type Photo,
  SlantLines,
  usePhotoStore,
  useStageAids,
  useStageView,
  useT,
} from '@photo/editor';
import { ontoSlant, type Size } from '@photo/engine';
import { IconButton } from '@photo/ui-fields';
import { RotateCwIcon, Trash2Icon } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { lengthsOf, withUnit } from '../../../shared/lib/lengths';
import { LengthNumber } from '../../../shared/ui/length-number';
import { SettledNumber } from '../../../shared/ui/settled-number';
import { letGuideGo, turnGuide, useGuideInHand } from '../model/hand';

/**
 * The guides over the photo, whatever tool is in hand, and the one a hand is
 * on: where it is said beside the pointer as it goes, and set by its number
 * once it was pressed.
 */
export function Guides({ photo, frame }: { photo: Photo; frame: Size }) {
  const hand = useGuideInHand(photo.id);
  const own = hand?.id && allGuides(photo).find(({ id }) => id === hand.id);
  const pressed = own && !hand.moving ? own : undefined;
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
          {moving.line ? (
            <SlantLines
              slants={[moving.line]}
              frame={frame}
              className={cn('stroke-brand', moving.away && 'opacity-30')}
            />
          ) : null}
          {(['x', 'y'] as const).map((axis) =>
            !moving.line && (moving.axis === axis || moving.axis === 'both') ? (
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
            angle={moving.line?.angle}
            away={moving.away}
            taken={!!moving.id}
          />
        </div>
      ) : null}
      {hand && pressed ? (
        <TurnHandle photo={photo} frame={frame} guide={pressed} at={hand.at} />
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
const beside = (
  { x, y }: { x: number; y: number },
  frame: Size,
  room = '10rem',
) => ({
  left: `clamp(0px, ${(x / frame.width) * 100}% + 10px, 100% - ${room})`,
  top: `clamp(0px, ${(y / frame.height) * 100}% + 10px, 100% - 3rem)`,
});

/** Where what is dragged is now, in the document's unit. */
function Said({
  photo,
  frame,
  axis,
  at,
  angle,
  away,
  taken,
}: {
  photo: Photo;
  frame: Size;
  axis: 'x' | 'y' | 'both';
  at: { x: number; y: number };
  /** Of one on a slant. */
  angle?: number;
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
        : angle !== undefined
          ? `${angle}°`
          : axis === 'both'
            ? `${said('x')}, ${said('y')}`
            : said(axis)}
    </span>
  );
}

/** How far from the place pressed what turns a guide stands on it, in CSS px. */
const ARM = 72;

/** What turns the guide that was pressed, on its line. */
function TurnHandle({
  photo,
  frame,
  guide,
  at,
}: {
  photo: Photo;
  frame: Size;
  guide: PlacedGuide | PlacedSlant;
  at: { x: number; y: number };
}) {
  const t = useT();
  const locked = useStageAids((s) => s.locked);
  if (locked) return null;
  const angle = guideAngle(guide);
  const by = ontoSlant(at, { ...guidePlace(guide, frame).through, angle });
  const turn = (angle * Math.PI) / 180;
  const share = (value: number, of: number) => `${(value / of) * 100}%`;
  return (
    <button
      type="button"
      aria-label={t('Turn this guide')}
      data-guide-turn
      onPointerDown={(event) => {
        event.stopPropagation();
        turnGuide(photo, event);
      }}
      className="absolute z-10 grid size-6 -translate-1/2 cursor-grab touch-none place-items-center rounded-full bg-brand text-brand-foreground shadow-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50 pointer-coarse:size-11"
      style={{
        left: `calc(${share(at.x + by.x, frame.width)} + ${Math.cos(turn) * ARM}px)`,
        top: `calc(${share(at.y + by.y, frame.height)} + ${Math.sin(turn) * ARM}px)`,
      }}
    >
      <RotateCwIcon className="size-3.5" />
    </button>
  );
}

/** Which way a guide runs, in degrees clockwise from level. */
export function AngleNumber({
  angle,
  onChange,
}: {
  angle: number;
  onChange: (angle: number) => void;
}) {
  const t = useT();
  return (
    <SettledNumber
      label={t('Angle')}
      mark="°"
      value={angle}
      min={-180}
      max={180}
      onChange={onChange}
      className="w-20"
    />
  );
}

/** A guide pressed: its place and its angle as numbers, and taken away. */
function GuideNumber({
  photo,
  frame,
  guide,
  at,
}: {
  photo: Photo;
  frame: Size;
  guide: PlacedGuide | PlacedSlant;
  at: { x: number; y: number };
}) {
  const t = useT();
  const { id } = guide;
  const angle = guideAngle(guide);
  const { axis, through } = guidePlace(guide, frame);
  const tag = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    tag.current?.querySelector('input')?.focus({ preventScroll: true });
    // Gone once anything else is pressed.
    const press = (event: PointerEvent) => {
      const on = event.target as Element;
      if (tag.current?.contains(on) || on.closest?.('[data-guide-turn]')) {
        return;
      }
      letGuideGo();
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
      style={beside(
        'at' in guide ? { ...at, [axis]: guide.at } : at,
        frame,
        '15rem',
      )}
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
        value={through[axis]}
        min={-1e6}
        max={1e6}
        onChange={(px) =>
          edit(photo.id, (now) =>
            'axis' in guide
              ? moveGuide(now, id, px)
              : setGuide(now, id, { ...through, [axis]: px }, angle, 'move'),
          )
        }
        className="w-24"
      />
      <AngleNumber
        angle={angle}
        onChange={(turn) =>
          edit(photo.id, (now) => {
            const by = ontoSlant(at, { ...through, angle });
            return setGuide(now, id, { x: at.x + by.x, y: at.y + by.y }, turn);
          })
        }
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
