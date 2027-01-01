'use client';

import {
  addPiece,
  finishPieces,
  type ToolStageProps,
  usePhotoStore,
  usePieces,
  useStageView,
  useT,
} from '@photo/editor';
import {
  mapPoint,
  openEnds,
  type PathXY,
  type Size,
  type Subpath,
  segmentCount,
  type Touch,
  withHandle,
} from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toEighth } from '../../../shared/lib/eighths';
import { lineD, pathD } from '../../../shared/lib/path-svg';
import { crossCursor } from '../../../shared/lib/stage/cross-cursor';
import {
  dragOnStage,
  type Moved,
  type XY,
} from '../../../shared/lib/stage/drag-on-stage';
import { pressAt, REACH } from '../../../shared/lib/stage/reach';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { usePaint } from '../../../shared/model/tools/paint';
import { inked, usePathLook } from '../../../shared/model/tools/path-look';
import { useLine } from '../../../shared/model/tools/photo-line';
import { InkOver } from '../../../shared/ui/ink';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import { Dots, Line } from '../../../shared/ui/stage/path-dots';
import {
  type Over,
  PhotoSurface,
} from '../../../shared/ui/stage/photo-surface';
import { TouchMark } from '../../../shared/ui/stage/touch-mark';
import {
  type Drawn,
  type DrawnPoint,
  drawnOf,
  type From,
  lineThrough,
  type Piece,
  type Way,
} from '../lib/drawn';
import { endUnder, hitOn, shownHandles } from '../lib/hit';
import { land, landingOf, touchOf } from '../lib/landing';
import { Twice } from '../lib/twice';
import { usePathOptions } from '../model/options';
import { letPointsGo } from '../model/points';
import { PathMarks } from './path-marks';
import { usePointPress } from './use-point-press';

const CURSOR = {
  draw: crossCursor(),
  close: crossCursor('M22 19a3 3 0 1 0 .01 0'),
  goOn: crossCursor('M19 26l6-8'),
  edit: 'default',
};

const PIXELS: Size = { width: 1, height: 1 };

const away = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);
const mirrored = (hand: XY, about: XY): XY => ({
  x: 2 * about.x - hand.x,
  y: 2 * about.y - hand.y,
});

/** What the press on its way makes of the line, or the hover would. */
type Draft = Drawn & {
  /** The last point is only where the hand is: its segment is drawn faintly. */
  ahead?: boolean;
  /** What its last point landed on. */
  touch?: Touch | null;
};

/**
 * The pen, and the curvature tool. With the pen a press is a corner and a
 * drag a curve; with the other each press is a place the curve goes
 * through. The next stretch shows as the hand goes. The first point closes
 * the line, Enter and Done leave it open; the end of the path selected
 * carries it on. ⇧ keeps to eight ways, ⌥ breaks a handle (or makes a
 * corner), Space moves the point being put, and while ⌘ is held the points
 * there are are edited.
 */
export function PenStage({
  photoId,
  way,
}: Pick<ToolStageProps, 'photoId'> & { way: Way }) {
  const t = useT();
  const frame = useFrame(photoId);
  const pieces = usePieces<Piece>(photoId);
  const view = useStageView((s) => s.views[photoId]);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const line = useLine(photoId);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [cursor, setCursor] = useState<keyof typeof CURSOR>('draw');
  const [twice] = useState(() => new Twice());
  const pressing = useRef(false);
  /** Where the keyboard put its last point. */
  const entered = useRef<XY | null>(null);
  const points = usePointPress(photoId);

  // In the picture's pixels, as everything here but what is kept.
  const drawn = useMemo((): Drawn => {
    const kept = drawnOf(pieces);
    return {
      ...kept,
      points: kept.points.map((point) => ({
        ...mapPoint(point, ({ x, y }) => ({
          x: x * frame.width,
          y: y * frame.height,
        })),
        ...(point.corner ? { corner: true } : {}),
      })),
    };
  }, [pieces, frame]);
  const landing = useMemo(() => landingOf(photo, frame), [photo, frame]);
  /** The path selected, when it is one the pen can go on with. */
  const open =
    line &&
    photo?.steps.some(
      ({ id, toolId }) => id === line.stepId && toolId === 'layer:path',
    )
      ? line
      : null;
  /** The other end of the path it goes on from: there it closes. */
  const other = useMemo(() => {
    const { from } = drawn;
    if (!from || open?.stepId !== from.stepId) return null;
    return (
      openEnds(open.path).find(
        ({ subpath, end }) => subpath === from.subpath && end !== from.end,
      )?.point ?? null
    );
  }, [drawn, open]);

  const share = (point: DrawnPoint): DrawnPoint => ({
    ...mapPoint(point, ({ x, y }) => ({
      x: x / frame.width,
      y: y / frame.height,
    })),
    ...(point.corner ? { corner: true } : {}),
  });
  const last = drawn.points.at(-1);
  /** The point a press there closes the line on. */
  const closing = (at: XY, reach: number) => {
    const goal = drawn.from ? other : drawn.points[0];
    const least = drawn.from ? 1 : way === 'pen' ? 2 : 3;
    return goal && drawn.points.length >= least && away(goal, at) <= reach
      ? goal
      : null;
  };
  const put = (piece: Piece) => addPiece(photoId, piece);

  /** Closes it: on its first point, coming in as `into` says, or on the other end of its path. */
  const close = (into?: XY) => {
    if (drawn.from && other) {
      put({
        add: share({ x: other.x, y: other.y, ...(into ? { in: into } : {}) }),
      });
      put({ close: true });
    } else put({ close: true, ...(into ? { into: share(into) } : {}) });
    finishPieces(photoId);
    twice.forget();
  };

  /** Where a press puts a point: on one of eight ways from the last, or on what is near. */
  const placeOf = (at: XY, eighths: boolean, lands: number): XY | Touch =>
    eighths && last
      ? toEighth(last, at, PIXELS)
      : // The next stretch is straight unless the last point's handle bends it.
        land(
          at,
          landing,
          lands,
          way === 'pen' && last && !last.out ? [last] : [],
        );
  /** A point put there, and what it landed on kept to be said. */
  const pointAt = ({ x, y }: XY | Touch): DrawnPoint => ({ x, y });

  const wants = (shift: boolean) => shift || usePathOptions.getState().eighths;

  const show = (to: Moved, finger: boolean, next: Draft) => {
    setDraft(next);
    if (finger) {
      showUnder(to, lineD(lineThrough(way, next.points, next.closed)), frame);
    }
  };

  /** Follows a press; `move` says what the line is by then, `drop` keeps it. */
  const drag = (
    event: ReactPointerEvent<HTMLElement>,
    {
      slop,
      finger,
      move,
      drop,
    }: {
      slop: number;
      finger: boolean;
      move: (to: Moved) => Draft;
      drop: (to: Moved) => void;
    },
  ) => {
    let now: Moved | null = null;
    pressing.current = true;
    setCursor('draw');
    dragOnStage(event, {
      photoId,
      frame,
      slop,
      move: (to) => {
        now = to;
        show(to, finger, move(to));
      },
      end: (done) => {
        pressing.current = false;
        fingerGone();
        setDraft(null);
        if (now?.dragged) twice.forget();
        if (done && now) drop(now);
      },
    });
  };

  /** One point more: a press, or with the pen a drag that pulls its handles out. */
  const putPoint = (
    event: ReactPointerEvent<HTMLElement>,
    from: { as: From; point: DrawnPoint } | null,
  ) => {
    const { finger, lands, slop } = pressAt(event, frame);
    let made: DrawnPoint = from
      ? { ...from.point, out: undefined }
      : { x: 0, y: 0 };
    let placed = !!from;
    let touch: Touch | null = null;
    let was: XY | null = null;
    /** ⌥ was held: the handle goes alone from then on, let go of first or not. */
    let alone = usePathOptions.getState().alone;
    const move = (to: Moved): Draft => {
      const { shift, alt } = to.keys;
      if (!placed) {
        const place = placeOf(to.at, wants(shift), lands);
        made = pointAt(place);
        touch = touchOf(place);
        placed = true;
      }
      if (way === 'curvature') {
        // It goes with the hand until it is let go of.
        if (!from && (to.dragged || to.space)) {
          made = pointAt(placeOf(to.at, wants(shift), lands));
        }
        if (!from) made = { ...made, corner: alt || undefined };
      } else if (to.space && was && !from) {
        const by = { x: to.at.x - was.x, y: to.at.y - was.y };
        const go = ({ x, y }: PathXY) => ({ x: x + by.x, y: y + by.y });
        made = mapPoint(made, go);
      } else if (to.dragged) {
        const hand = wants(shift) ? toEighth(made, to.at, PIXELS) : to.at;
        alone ||= alt;
        made = {
          ...made,
          out: hand,
          ...(alone || from ? {} : { in: mirrored(hand, made) }),
        };
      }
      was = to.at;
      return { ...drawn, points: [...drawn.points, made], touch };
    };
    drag(event, {
      slop,
      finger,
      move,
      drop: () => put({ add: share(made), ...(from ? { from: from.as } : {}) }),
    });
  };

  /** A point there already changed by the hand: moved, or a handle of the pen's. */
  const change = (
    event: ReactPointerEvent<HTMLElement>,
    index: number,
    by: (point: DrawnPoint, to: Moved) => DrawnPoint,
    /** Let go of where it was pressed. */
    still?: (point: DrawnPoint) => DrawnPoint | null,
  ) => {
    const { finger, slop } = pressAt(event, frame);
    const point = drawn.points[index];
    const withPoint = (next: DrawnPoint): Draft => ({
      ...drawn,
      points: drawn.points.map((each, i) => (i === index ? next : each)),
    });
    drag(event, {
      slop,
      finger,
      move: (to) => (to.dragged ? withPoint(by(point, to)) : drawn),
      drop: (to) => {
        const next = to.dragged ? by(point, to) : still?.(point);
        if (next) put({ put: index, point: share(next) });
      },
    });
  };

  const moved =
    (from: XY, lands: number) =>
    (point: DrawnPoint, to: Moved): DrawnPoint => {
      const hand = {
        x: point.x + to.at.x - from.x,
        y: point.y + to.at.y - from.y,
      };
      const goal = wants(to.keys.shift)
        ? toEighth(point, hand, PIXELS)
        : land(hand, landing, lands);
      const by = { x: goal.x - point.x, y: goal.y - point.y };
      return {
        ...mapPoint(point, ({ x, y }) => ({ x: x + by.x, y: y + by.y })),
        ...(point.corner ? { corner: true } : {}),
      };
    };

  /** ⌘ held: a point or a handle of the line being drawn is taken instead. */
  const editDrawn = (event: ReactPointerEvent<HTMLElement>) => {
    const { at, reach, lands } = pressAt(event, frame);
    const path = [lineThrough('pen', drawn.points, false)];
    const all = path[0].points.map((_, point) => ({ subpath: 0, point }));
    const hit = hitOn(path, at, reach, shownHandles(path, all));
    if (hit?.kind === 'point') {
      change(event, hit.place.point, moved(at, lands));
    } else if (hit?.kind === 'handle') {
      change(event, hit.place.point, (point, to) =>
        withHandle(
          point,
          hit.part,
          wants(to.keys.shift) ? toEighth(point, to.at, PIXELS) : to.at,
          to.keys.alt || usePathOptions.getState().alone,
        ),
      );
    }
  };

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const { at, reach, lands, finger, slop } = pressAt(event, frame);
    entered.current = null;
    if (event.metaKey || event.ctrlKey) {
      if (drawn.points.length) editDrawn(event);
      else points.press(event);
      return;
    }
    letPointsGo();
    const goal = closing(at, reach);
    if (way === 'curvature' && drawn.points.length) {
      const again = twice.press(event);
      const index = drawn.points.findIndex((each) => away(each, at) <= reach);
      if (index >= 0) {
        change(event, index, moved(at, lands), ({ corner, ...point }) => {
          if (again) return corner ? point : { ...point, corner: true };
          if (goal) close();
          return null;
        });
        return;
      }
    }
    if (goal) {
      let into: XY | undefined;
      drag(event, {
        slop,
        finger,
        move: (to) => {
          const hand = wants(to.keys.shift)
            ? toEighth(goal, to.at, PIXELS)
            : to.at;
          into = to.dragged && way === 'pen' ? mirrored(hand, goal) : undefined;
          const end = { x: goal.x, y: goal.y, ...(into ? { in: into } : {}) };
          if (drawn.from) {
            return { ...drawn, points: [...drawn.points, end] };
          }
          const [first, ...rest] = drawn.points;
          return {
            ...drawn,
            closed: true,
            points: [{ ...first, ...(into ? { in: into } : {}) }, ...rest],
          };
        },
        drop: () => close(into),
      });
      return;
    }
    if (way === 'pen' && last && away(last, at) <= reach) {
      // The last point again: the line goes on from it straight, or as it is pulled.
      change(
        event,
        drawn.points.length - 1,
        (point, to) => ({
          ...point,
          out: wants(to.keys.shift) ? toEighth(point, to.at, PIXELS) : to.at,
        }),
        (point) => (point.out ? { ...point, out: undefined } : null),
      );
      return;
    }
    const end = !last && open ? endUnder(open.path, at, reach) : null;
    putPoint(
      event,
      end && open
        ? {
            as: { stepId: open.stepId, subpath: end.subpath, end: end.end },
            // It is left as it is gone away from: at a start, that is backwards.
            point: {
              x: end.point.x,
              y: end.point.y,
              ...(end.end === 'end'
                ? { in: end.point.in ?? undefined }
                : { in: end.point.out ?? undefined }),
            },
          }
        : null,
    );
  };

  const onHover = (over: Over | null) => {
    if (pressing.current) return;
    if (!over) {
      setDraft(null);
      return;
    }
    const { at, px, shift, mod } = over;
    if (mod) {
      setDraft(null);
      setCursor('edit');
      return;
    }
    const reach = REACH.mouse * px;
    if (!last) {
      setDraft(null);
      setCursor(open && endUnder(open.path, at, reach) ? 'goOn' : 'draw');
      return;
    }
    const goal = closing(at, reach);
    setCursor(goal ? 'close' : 'draw');
    const next = goal ?? placeOf(at, wants(shift), 6 * px);
    setDraft(
      goal && !drawn.from
        ? { ...drawn, closed: true, ahead: true }
        : {
            ...drawn,
            points: [...drawn.points, { x: next.x, y: next.y }],
            ahead: true,
            touch: touchOf(next),
          },
    );
  };

  const onEnter = (at: XY) => {
    const before = entered.current;
    if (before && away(before, at) < 1) {
      // The same place again ends the line there.
      entered.current = null;
      finishPieces(photoId);
      return;
    }
    if (closing(at, REACH.mouse)) {
      entered.current = null;
      close();
      return;
    }
    entered.current = at;
    const end = !last && open ? endUnder(open.path, at, REACH.mouse) : null;
    if (end && open) {
      const { subpath, end: which, point } = end;
      put({
        add: share({
          x: point.x,
          y: point.y,
          in: (which === 'end' ? point.in : point.out) ?? undefined,
        }),
        from: { stepId: open.stepId, subpath, end: which },
      });
    } else put({ add: share(at) });
  };

  // Picked while it is drawn, they are its own at once.
  const look = usePathLook();
  const paint = usePaint();

  const shown: Draft = draft ?? drawn;
  const whole = lineThrough(way, shown.points, shown.closed);
  const count = segmentCount(whole);
  // What the next press would add is faint: the last segment.
  const firm = shown.ahead ? count - 1 : count;
  const upTo = shown.ahead && !shown.closed ? -1 : undefined;
  const there: Subpath = {
    closed: whole.closed && !shown.ahead,
    points: whole.points.slice(0, upTo),
  };
  const end = [{ subpath: 0, point: there.points.length - 1 }];

  return (
    <PhotoSurface
      photoId={photoId}
      frame={frame}
      view={view}
      cursor={CURSOR[cursor]}
      onPress={onPress}
      onHover={onHover}
      onEnter={onEnter}
      waits={pieces.length > 0}
      tellsKeys
      words={{
        label: t('Draw a path on the photo'),
        about: t(
          'Enter puts a cross on the photo, and Enter again puts a point there. The arrow keys move it. Enter twice in one place ends the line.',
        ),
      }}
    >
      {drawn.points.length ? null : points.picked.length ? points.marks : null}
      {open && !points.picked.length ? (
        <OnPicture frame={frame}>
          <Line d={pathD(open.path)} faint />
          <Dots
            places={openEnds(open.path).map(({ point }) => point)}
            shape="round"
          />
        </OnPicture>
      ) : null}
      <InkOver
        photoId={photoId}
        frame={frame}
        live={
          shown.points.length && !drawn.from
            ? inked(
                { d: lineD(whole, 0, firm), closed: there.closed, frame },
                look,
                paint,
              )
            : null
        }
      />
      {shown.points.length ? (
        <>
          <OnPicture frame={frame}>
            {shown.ahead ? <Line d={lineD(whole, firm)} faint /> : null}
          </OnPicture>
          <PathMarks
            path={[there]}
            d={lineD(whole, 0, firm)}
            frame={frame}
            picked={end}
            handles={way === 'pen' ? shownHandles([there], end) : []}
          />
        </>
      ) : null}
      <TouchMark touch={shown.touch} frame={frame} />
      <span
        hidden
        data-pen-points={drawn.points.length}
        data-pen-hint={cursor}
      />
    </PhotoSurface>
  );
}
