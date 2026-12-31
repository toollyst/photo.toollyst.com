'use client';

import {
  follow,
  isModKey,
  isTypingTarget,
  selectOne,
  type ToolStageProps,
  useEscape,
  useStageView,
  useT,
} from '@photo/editor';
import {
  edgePlaces,
  isVariableWidth,
  nearestOnLines,
  type OnLine,
  type PathXY,
  placeOnLine,
  sidesOf,
  widthEdges,
  widthShare,
  withWidthAt,
} from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useEffectEvent,
  useMemo,
  useState,
} from 'react';

import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { LANDS, pressAt, REACH } from '../../../shared/lib/stage/reach';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { lineUnder } from '../../../shared/model/tools/photo-line';
import { ARROWS } from '../../../shared/ui/key-cross';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import { Dots, Line } from '../../../shared/ui/stage/path-dots';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import {
  changeWidths,
  letWidthGo,
  pickWidth,
  putWidths,
  usePickedOn,
  useWideLine,
  useWidthSide,
  type WideLine,
  withPlace,
} from '../model/widths';

/** What pulls a width stands so far (CSS px) out from the line's edge: a thin line has it in reach too. */
const OUT = 12;
/** What takes the arrow keys itself. */
const OWN_ARROWS =
  '[role="slider"], [role="tablist"], [role="radiogroup"], [role="toolbar"], [role="menu"]';

/** A width point where it is: on the line, and what pulls it on either side. */
type Bar = { index: number; on: Omit<OnLine, 'away'>; pulls: [XY, XY] };

/** How far the line goes to its one side and to its other at a place, in pixels. */
const sidesAt = ({ width, points, closed }: WideLine, at: number) => {
  const [one, other] = sidesOf(widthShare('custom', points, closed)(at / 100));
  return [width * one, width * other] as const;
};

const off = ({ x, y }: PathXY, across: number, by: number): XY => ({
  x: x + Math.cos(across) * by,
  y: y + Math.sin(across) * by,
});

/** Every width point on every part of the line. `px`: photo pixels to one of the screen. */
function barsOf(line: WideLine, px: number): Bar[] {
  return line.lines.flatMap((each, part) =>
    each
      ? line.points.map(({ at }, index) => {
          const on = placeOnLine(each, part, at);
          const [one, other] = sidesAt(line, at);
          return {
            index,
            on,
            pulls: [
              off(on.point, on.across, one + OUT * px),
              off(on.point, on.across, -other - OUT * px),
            ],
          };
        })
      : [],
  );
}

const between = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);

/** What is under a hand: a point or what pulls it, else the line anywhere on it. */
type Under =
  | { kind: 'point'; bar: Bar; side: number }
  | { kind: 'line'; on: OnLine };

function underOf(
  line: WideLine,
  at: XY,
  reach: number,
  px: number,
): Under | null {
  let best: { bar: Bar; side: number; far: number } | null = null;
  for (const bar of barsOf(line, px)) {
    for (const [side, place] of [
      [0, bar.on.point],
      [1, bar.pulls[0]],
      [-1, bar.pulls[1]],
    ] as const) {
      const far = between(place, at);
      if (far <= reach && (!best || far < best.far)) best = { bar, side, far };
    }
  }
  if (best) return { kind: 'point', bar: best.bar, side: best.side };
  const on = nearestOnLines(line.lines, at);
  return on && on.away <= Math.max(...sidesAt(line, on.at)) + reach
    ? { kind: 'line', on }
    : null;
}

/**
 * How wide a line is, changed on the photo: pulled away from the line it is
 * wider there, pushed to it thinner, and along the line the place moves. A
 * press on the line puts a place there. With ⌥ held, or as the options
 * say, only the side it is pulled from changes. Each reaches to the places beside
 * it, or as far as the options say. By key, `,` and `.` go from one to the next, the arrows change the
 * one picked, and ⌫ takes it away.
 */
export function WidthStage({ photoId }: Pick<ToolStageProps, 'photoId'>) {
  const t = useT();
  const frame = useFrame(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const line = useWideLine(photoId);
  const picked = usePickedOn(line);
  const [over, setOver] = useState<{ on: OnLine; px: number } | null>(null);
  const [px, setPx] = useState(1);

  useEscape('work', letWidthGo);
  useEffect(() => () => void letWidthGo(), []);

  const press = (event: ReactPointerEvent<HTMLElement>) => {
    const { at: from, place, reach, finger, slop } = pressAt(event, frame);
    const scale = reach / (finger ? REACH.finger : REACH.mouse);
    const hit = line && underOf(line, from, reach, scale);
    setOver(null);
    setPx(scale);
    if (!line || !hit) {
      follow(event, {
        of: [],
        slop,
        move: () => {},
        end: (done, moved) => {
          if (!done || moved) return;
          const other = lineUnder(photoId, from, reach);
          if (other) selectOne(photoId, { kind: 'step', stepId: other });
          else letWidthGo();
        },
      });
      return;
    }
    const { stepId, width } = line;
    const near =
      hit.kind === 'line'
        ? withPlace(line, hit.on.at)
        : { points: [...line.points], index: hit.bar.index };
    const on = hit.kind === 'line' ? hit.on : hit.bar.on;
    const { index } = near;
    const start = near.points[index];
    const added = near.points.length > line.points.length;
    /** Whole at 100 %; a line with no outline yet is as wide as the first will be. */
    const whole = width || Math.min(frame.width, frame.height) / 100;
    const normal = { x: Math.cos(on.across), y: Math.sin(on.across) };
    const along = { x: normal.y, y: -normal.x };
    const across = (to: XY) =>
      (to.x - from.x) * normal.x + (to.y - from.y) * normal.y;
    // The side it is pulled from: that of the edge pressed; from its middle, wherever it goes.
    const here =
      (from.x - on.point.x) * normal.x + (from.y - on.point.y) * normal.y;
    let side =
      hit.kind === 'point' && hit.side
        ? hit.side
        : Math.abs(here) > scale
          ? Math.sign(here)
          : 0;
    let way: 'width' | 'place' | null = null;
    follow(event, {
      of: [],
      slop,
      move: (e) => {
        const hand = place(e);
        const out = across(hand);
        if (!way) {
          const run = (hand.x - from.x) * along.x + (hand.y - from.y) * along.y;
          way = Math.abs(run) > Math.abs(out) ? 'place' : 'width';
          side ||= Math.sign(out) || 1;
        }
        const more = (100 * out * side) / whole;
        const one = start.one ?? start.width / 2;
        const next =
          way === 'width'
            ? withWidthAt(
                near.points,
                index,
                e.altKey || useWidthSide.getState().alone
                  ? side > 0
                    ? { one: one + more }
                    : { other: start.width - one + more }
                  : { width: start.width + 2 * more },
              )
            : withWidthAt(near.points, index, {
                at: nearestOnLines(line.lines, hand, on.part)?.at ?? start.at,
              });
        putWidths(photoId, stepId, next);
        pickWidth(stepId, index);
        if (finger) {
          const client = { x: e.clientX, y: e.clientY };
          const keys = { shift: e.shiftKey, alt: e.altKey };
          showUnder(
            { at: hand, client, keys, trail: [], dragged: true, space: false },
            '',
            frame,
          );
        }
      },
      end: (done, moved) => {
        fingerGone();
        if (!done || moved) return;
        // Pressed, not dragged: the place is there to be changed.
        if (added) putWidths(photoId, stepId, near.points);
        pickWidth(stepId, index);
      },
    });
  };

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (isModKey(event) || isTypingTarget(event.target)) return;
    if (!line) return;
    const { target, key, shiftKey, altKey } = event;
    if (altKey && !(key in ARROWS)) return;
    const by = ARROWS[key];
    const step = shiftKey ? 10 : 1;
    if (key === ',' || key === '.') {
      const count = line.points.length;
      if (!count) return;
      const from = picked < 0 ? (key === '.' ? -1 : 0) : picked;
      pickWidth(line.stepId, (from + (key === '.' ? 1 : -1) + count) % count);
    } else if (picked < 0) {
      return;
    } else if (key === 'Backspace' || key === 'Delete') {
      if (!event.repeat) takeWidthAway(photoId, picked);
    } else if (
      !by ||
      (target instanceof Element && target.closest(OWN_ARROWS))
    ) {
      return;
    } else {
      const { at, width, one = width / 2 } = line.points[picked];
      // With ⌥ its one side with ↑ and ↓, its other with → and ←.
      const more = (by.x || by.y) * step;
      changeWidths(
        photoId,
        ({ points, width: whole }) => ({
          points: withWidthAt(
            points,
            picked,
            // A pixel of the photo wider or thinner, or a hundredth along.
            altKey
              ? by.y
                ? { one: one - (more * 100) / (whole || 1) }
                : { other: width - one + (more * 100) / (whole || 1) }
              : by.y
                ? { width: width - (by.y * step * 100) / (whole || 1) }
                : { at: at + by.x * step },
          ),
          index: picked,
        }),
        altKey ? `side ${by.y ? 'one' : 'other'}` : by.y ? 'wide' : 'along',
      );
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
    if (now) setPx(now.px);
    const hit =
      now && line && underOf(line, now.at, LANDS.mouse * now.px, now.px);
    setOver(now && hit?.kind === 'line' ? { on: hit.on, px: now.px } : null);
  };
  const onEnter = (at: XY) => {
    const on = line && nearestOnLines(line.lines, at);
    if (!line || !on) return;
    const { points, index } = withPlace(line, on.at, 1);
    if (points.length > line.points.length) {
      putWidths(photoId, line.stepId, points);
    }
    pickWidth(line.stepId, index);
  };

  const bars = line ? barsOf(line, px) : [];
  const lines = line?.lines;
  const places = useMemo(
    () => (lines ? edgePlaces(lines, 4 * px) : null),
    [lines, px],
  );
  const edges = useMemo(
    () => (line && places ? widthEdges(places, line.width, line.points) : []),
    [line, places],
  );
  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={over ? crossCursor('M22 18v8M18 22h8') : crossCursor()}
      onPress={press}
      onHover={onHover}
      onEnter={onEnter}
      words={{
        label: t('Change the line’s width on the photo'),
        about: t(
          'Enter puts a cross on the photo and the arrows move it; Enter again puts a place on the line. Then the arrows make it wider or move it, and Delete takes it away.',
        ),
      }}
    >
      {line ? (
        <OnPicture frame={frame}>
          <g data-width-line={line.points.length}>
            <Line d={edges.map(lineD).join('')} faint />
            <Line d={bars.map(({ pulls: [a, b] }) => lineD([a, b])).join('')} />
            <Dots
              places={bars.flatMap(({ pulls }) => pulls)}
              shape="round"
              small
            />
            <Dots
              places={bars
                .filter(({ index }) => index !== picked)
                .map(({ on }) => on.point)}
              shape="square"
            />
            <Dots
              places={bars
                .filter(({ index }) => index === picked)
                .map(({ on }) => on.point)}
              shape="square"
              full
            />
            {over ? <Dots places={[over.on.point]} shape="round" /> : null}
          </g>
        </OnPicture>
      ) : null}
    </PhotoSurface>
  );
}

const lineD = (places: readonly PathXY[]) =>
  places.length
    ? `M${places.map(({ x, y }) => `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`).join('L')}`
    : '';

/** Takes one width point away; where none is left that changes it, the line is even. */
export function takeWidthAway(photoId: string, index: number) {
  changeWidths(
    photoId,
    ({ points }) => {
      const left = points.filter((_, i) => i !== index);
      const even = !isVariableWidth('custom', left);
      return {
        points: even ? [] : left,
        index: Math.min(index, left.length - 1),
      };
    },
    `gone:${index}`,
  );
}
