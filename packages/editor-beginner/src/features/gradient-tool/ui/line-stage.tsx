'use client';

import { type GradientIn, gradientColors } from '@photo/doc';
import {
  follow,
  isModKey,
  isTypingTarget,
  usePhotoStore,
  useStageView,
  useT,
} from '@photo/editor';
import type { GradientHandles } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
} from 'react';

import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import {
  alongLine,
  inEighths,
  lerp,
  nearest,
} from '../../../shared/lib/stage/places';
import { LANDS, pressAt } from '../../../shared/lib/stage/reach';
import {
  addColorAt,
  changeColor,
  pickGradientColor,
  takeColorAway,
  usePickedColor,
} from '../../../shared/model/tools/gradient';
import { ARROWS } from '../../../shared/ui/key-cross';
import { ColorDots } from '../../../shared/ui/stage/color-dots';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import { Dots, Line } from '../../../shared/ui/stage/path-dots';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { lineOf, putLine } from '../model/line';
import type { Graded } from '../model/on-photo';

const OWN_ARROWS =
  '[role="slider"], [role="tablist"], [role="radiogroup"], [role="toolbar"], [role="menu"]';

const lineD = (a: XY, b: XY) => `M${a.x} ${a.y}L${b.x} ${b.y}`;

/** What of the line a press is on. */
type Under =
  | { on: 'color'; index: number }
  | { on: 'focus' }
  | { on: 'line'; share: number }
  | null;

/**
 * A gradient's line on the photo: its ends dragged where they should be,
 * each color along it, one more put where the line is pressed. A drag
 * anywhere else draws the line anew. By key, `,` and `.` go from color to
 * color, the arrows move the one picked, and ⌫ takes it away.
 */
export function GradientLineStage({
  photoId,
  graded,
}: {
  photoId: string;
  graded: Graded;
}) {
  const t = useT();
  const { stepId, frame, out, into } = graded;
  const view = useStageView((s) => s.views[photoId]);
  const where: GradientIn = { stepId, of: 'fill' };
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const list = useMemo(
    () => (photo && gradientColors(photo, { stepId, of: 'fill' })) ?? [],
    [photo, stepId],
  );
  const picked = usePickedColor(where, list.length);
  /** While a round gradient's edge is dragged it is where the hand is. */
  const [held, setHeld] = useState<GradientHandles | null>(null);
  const [over, setOver] = useState<XY | null>(null);
  const line = held ?? lineOf(graded);
  const ends = line && { from: out(line.from), to: out(line.to) };
  const focus = line?.focus && out(line.focus);
  const offMiddle =
    !!line?.focus &&
    Math.hypot(line.focus.x - line.from.x, line.focus.y - line.from.y) > 0.01;
  const places = ends
    ? list.map(({ at }) => lerp(ends.from, ends.to, at / 100))
    : [];

  const underOf = (at: XY, reach: number): Under => {
    if (!ends) return null;
    // Until it is moved the focal point is under the middle: ⌥ takes it.
    if (focus && offMiddle && nearest([focus], at, reach) === 0) {
      return { on: 'focus' };
    }
    const index = nearest(places, at, reach);
    if (index >= 0) return { on: 'color', index };
    const { share, away } = alongLine(ends.from, ends.to, at);
    return away <= reach && list.length ? { on: 'line', share } : null;
  };

  const press = (event: ReactPointerEvent<HTMLElement>) => {
    const { at: from, place, reach, finger, slop } = pressAt(event, frame);
    const under: Under =
      event.altKey && focus ? { on: 'focus' } : underOf(from, reach);
    const start = line;
    setOver(null);
    /** Which color is dragged: none while it is the line or its middle. */
    let color = under?.on === 'color' ? under.index : -1;
    if (color >= 0) pickGradientColor(where, color);
    const last = list.length - 1;
    follow(event, {
      of: [stepId],
      slop: under?.on === 'line' ? 0 : slop,
      start: () => {
        if (under?.on !== 'line') return;
        color = addColorAt(photoId, where, under.share * 100);
      },
      move: (moved) => {
        let hand = place(moved);
        if (finger) {
          showUnder(
            {
              at: hand,
              client: { x: moved.clientX, y: moved.clientY },
              keys: { shift: moved.shiftKey, alt: moved.altKey },
              trail: [],
              dragged: true,
              space: false,
            },
            '',
            frame,
          );
        }
        if (!under) {
          // A line drawn anew, from where it was pressed.
          if (moved.shiftKey) hand = inEighths(from, hand);
          const made: GradientHandles = {
            kind: start?.kind ?? 'linear',
            from: into(from),
            to: into(hand),
          };
          setHeld(start && start.kind !== 'linear' ? made : null);
          putLine(
            photoId,
            graded,
            made,
            start || graded.kind === 'layer' ? {} : { fillStyle: 'gradient' },
          );
          return;
        }
        if (!start || !ends) return;
        if (under.on === 'focus') {
          putLine(photoId, graded, { ...start, focus: into(hand) });
          return;
        }
        if (under.on === 'line' || (color > 0 && color < last)) {
          const { share } = alongLine(ends.from, ends.to, hand);
          changeColor(photoId, where, color, {
            at: Math.round(share * 1000) / 10,
          });
          return;
        }
        const other = color === 0 ? ends.to : ends.from;
        const wholeMoves = color === 0 && start.kind !== 'linear';
        if (moved.shiftKey && !wholeMoves) hand = inEighths(other, hand);
        const at = into(hand);
        if (wholeMoves) {
          const by = { x: at.x - start.from.x, y: at.y - start.from.y };
          const shift = (each: XY) => ({ x: each.x + by.x, y: each.y + by.y });
          putLine(photoId, graded, {
            ...start,
            from: at,
            to: shift(start.to),
            ...(start.focus ? { focus: shift(start.focus) } : {}),
          });
          return;
        }
        const made = {
          ...start,
          ...(color === 0 ? { from: at } : { to: at }),
        };
        if (start.kind === 'around') setHeld(made);
        putLine(photoId, graded, made);
      },
      end: () => {
        fingerGone();
        setHeld(null);
      },
    });
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.altKey || isModKey(event) || isTypingTarget(event.target)) return;
    if (!line || !ends || !list.length) return;
    const { key, target, shiftKey } = event;
    const last = list.length - 1;
    const by = ARROWS[key];
    if (key === ',' || key === '.') {
      const order = list
        .map((each, index) => ({ at: each.at, index }))
        .sort((a, b) => a.at - b.at);
      const from = order.findIndex(({ index }) => index === picked);
      const to = (from + (key === '.' ? 1 : -1) + order.length) % order.length;
      pickGradientColor(where, order[to].index);
    } else if (key === 'Delete' || key === 'Backspace') {
      if (!event.repeat) takeColorAway(photoId, where, picked);
    } else if (
      !by ||
      (target instanceof Element && target.closest(OWN_ARROWS))
    ) {
      return;
    } else if (picked > 0 && picked < last) {
      const step = (by.x || by.y) * (shiftKey ? 10 : 1);
      changeColor(photoId, where, picked, {
        at: Math.min(100, Math.max(0, list[picked].at + step)),
      });
    } else {
      // An end, by pixels of the photo.
      const step = shiftKey ? 10 : 1;
      const end = picked ? 'to' : 'from';
      const at = into({
        x: ends[end].x + by.x * step,
        y: ends[end].y + by.y * step,
      });
      putLine(photoId, graded, { ...line, [end]: at });
    }
    event.preventDefault();
    event.stopPropagation();
  });
  useEffect(() => {
    const heard = (event: KeyboardEvent) => onKey(event);
    window.addEventListener('keydown', heard, true);
    return () => window.removeEventListener('keydown', heard, true);
  }, []);

  const onHover = (now: Over | null) => {
    const under = now && underOf(now.at, LANDS.mouse * now.px);
    setOver(
      under?.on === 'line' && ends
        ? lerp(ends.from, ends.to, under.share)
        : null,
    );
  };

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={over ? crossCursor('M22 18v8M18 22h8') : crossCursor()}
      onPress={press}
      onHover={onHover}
      words={{
        label: t('Drag the gradient on the photo'),
        about: t(
          'Comma and period go from color to color, the arrow keys move the one picked, and Delete takes it away.',
        ),
      }}
    >
      {ends ? (
        <OnPicture frame={frame}>
          <g data-gradient-line={list.length}>
            <Line d={lineD(ends.from, ends.to)} />
            {focus && offMiddle ? (
              <>
                <Line d={lineD(ends.from, focus)} faint />
                <Dots places={[focus]} shape="square" small />
              </>
            ) : null}
            {over ? <Dots places={[over]} shape="round" small /> : null}
            <ColorDotsOf list={list} places={places} picked={picked} />
          </g>
        </OnPicture>
      ) : null}
    </PhotoSurface>
  );
}

/** The one picked is drawn over the others. */
function ColorDotsOf({
  list,
  places,
  picked,
}: {
  list: readonly { color: string }[];
  places: readonly XY[];
  picked: number;
}) {
  const dots = list.map(({ color }, index) => ({
    at: places[index],
    color,
    picked: index === picked,
  }));
  return (
    <ColorDots
      dots={[...dots].sort((a, b) => Number(a.picked) - Number(b.picked))}
    />
  );
}
