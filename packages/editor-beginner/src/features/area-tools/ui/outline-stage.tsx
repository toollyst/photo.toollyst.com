'use client';

import type { AreaChange } from '@photo/doc';
import {
  addPiece,
  aimedAt,
  cn,
  deselect,
  finishPieces,
  type ToolStageProps,
  usePieces,
  useTools,
} from '@photo/editor';
import type { Magnet } from '@photo/engine';
import {
  type PointerEvent as ReactPointerEvent,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { toEighth } from '../../../shared/lib/eighths';
import {
  keysOf,
  type Moved,
  pictureUnder,
} from '../../../shared/lib/stage/drag-on-stage';
import { useFrame } from '../../../shared/lib/use/use-frame';
import { DrawnLine, OnPicture } from '../../../shared/ui/stage/drawn-line';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import type { XY } from '../lib/box';
import { type Held, KeysHeld } from '../lib/keys';
import { linePath } from '../lib/live-line';
import { goesRound, lineOf, type Piece, thinned } from '../lib/outline';
import { pressOnPhoto } from '../lib/press-on-photo';
import { useLiveLine } from '../lib/use-live-line';
import { useMagnet } from '../lib/use-magnet';
import { useAreaTools } from '../model/options';
import { canClose, selectOutline } from '../model/select';
import { AreaSurface, type Hover } from './area-surface';

/** How far (CSS px) a press goes before it is a drag. */
const SLOP = { mouse: 3, finger: 8 };
/** The first point takes a press this near (CSS px): a finger's place is 44 across. */
const CLOSES = { mouse: 8, finger: 22 };
/** Two presses this soon (ms) and near (CSS px) are one pressed twice. */
const TWICE = { soon: 400, mouse: 4, finger: 16 };
/** A finger that rests this long (ms) looks for its place, and draws no line. */
const REST = 250;

const away = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);

const areaOf = (photoId: string) => aimedAt(photoId)?.area;

/**
 * The lasso, the polygon and the magnetic lasso. A press puts a corner, a
 * drag draws the stretch by hand, or, magnetic, along the edge near it,
 * which it does as the mouse goes too; the first point, a second press,
 * Enter or Done closes it. The lasso closes as soon as it is let go of,
 * unless ⌥ says it goes on by corners. Until it is closed what was selected
 * stays.
 */
export function OutlineStage({
  photoId,
  way,
}: Pick<ToolStageProps, 'photoId'> & {
  way: 'lasso' | 'polygon' | 'magnetic';
}) {
  const frame = useFrame(photoId);
  const pieces = usePieces<Piece>(photoId);
  const [keys] = useState(() => new KeysHeld());
  const live = useLiveLine();
  const { within, line } = live;
  const pressing = useRef(false);
  /** What the outline does to what is selected, said by its first press. */
  const change = useRef<AreaChange>('replace');
  /** The last press that was no drag; `closed`: it closed the outline. */
  const tapped = useRef<{ time: number; client: XY; closed: boolean } | null>(
    null,
  );
  /** Where the keyboard put its last corner. */
  const entered = useRef<XY | null>(null);
  /** The next press closes it: the pointer is on the first point. */
  const [closes, setCloses] = useState(false);

  // In the picture's pixels, as everything here but what is kept.
  const points = useMemo(
    () =>
      lineOf(pieces).map(({ x, y }) => ({
        x: x * frame.width,
        y: y * frame.height,
      })),
    [pieces, frame],
  );
  const last = points.at(-1);
  const ready = useMemo(() => canClose(photoId, pieces), [photoId, pieces]);

  const kept = (all: readonly XY[]) =>
    all.map(({ x, y }) => ({ x: x / frame.width, y: y / frame.height }));
  /** Those there are by now, in the middle of a press too. */
  const piecesNow = () =>
    (useTools.getState().hands[photoId]?.pieces ?? []) as readonly Piece[];
  /** One piece more, 0–1; the first says what the outline does. */
  const add = (all: readonly XY[]) =>
    addPiece(photoId, {
      points: all,
      ...(piecesNow().length ? {} : { change: change.current }),
    } satisfies Piece);

  const magnet = useMagnet({
    on: way === 'magnetic',
    photoId,
    frame,
    last,
    live,
    settled: (stretch) => add(kept(stretch)),
  });

  /** How far the first point is from a place on the screen, in CSS px. */
  const fromFirst = (client: XY) => {
    const own = within.current;
    if (!own || !points.length) return Number.POSITIVE_INFINITY;
    const box = pictureUnder(own).getBoundingClientRect();
    return away(client, {
      x: box.left + (points[0].x * box.width) / frame.width,
      y: box.top + (points[0].y * box.height) / frame.height,
    });
  };

  /** Where a corner goes: the place itself, or on one of eight ways from the last. */
  const cornerAt = (at: XY, eighths: boolean) =>
    eighths && last ? toEighth(last, at, { width: 1, height: 1 }) : at;

  /** Straight on to a place from where the outline ends. */
  const lead = (to: XY) => {
    if (last) line.current?.set(linePath([last, to]));
    else line.current?.clear();
  };

  /** On to where the hand is, as the next press would put it. */
  const aim = (at: XY, held: Held, near: boolean) => {
    const { shift, alt } = held;
    const follows = magnet.current;
    if (!follows || alt) {
      follows?.rest();
      lead(near ? points[0] : cornerAt(at, shift));
    } else if (near) follows.aim(points[0]);
    else follows.move([at]);
  };

  const count = useRef(pieces.length);
  useEffect(() => {
    if (!pieces.length) entered.current = null;
    // Taken back: a press there again is a new one, not its second.
    if (pieces.length < count.current && !tapped.current?.closed) {
      tapped.current = null;
    }
    count.current = pieces.length;
  }, [pieces]);

  const onPress = (event: ReactPointerEvent<HTMLElement>) => {
    const finger = event.pointerType === 'touch';
    const by = finger ? 'finger' : 'mouse';
    const here = { x: event.clientX, y: event.clientY };
    const time = event.timeStamp;
    const picture = pictureUnder(event.currentTarget);
    const before = tapped.current;
    const again =
      !!before &&
      time - before.time < TWICE.soon &&
      away(before.client, here) <= TWICE[by];
    tapped.current = null;
    // The second of two presses, the first of which closed it already.
    if (again && before.closed) return;

    const started = pieces.length > 0;
    const selected = !!areaOf(photoId);
    // How it changes what is selected is said by its first press alone.
    if (!started) {
      change.current =
        keys.press(keysOf(event), selected) ?? useAreaTools.getState().change;
    }
    const fresh = !started && selected && change.current === 'replace';
    const byHand = way === 'lasso' && !started;

    /** Drawn by hand, from where it was pressed. */
    let trail: XY[] = [];
    /** Along the edge, from there. */
    let following = false;
    let farthest = 0;
    let looking = false;
    const rest =
      finger && way !== 'magnetic'
        ? setTimeout(() => {
            looking = !trail.length;
          }, REST)
        : undefined;
    let from: XY | null = null;

    const went = (places: readonly XY[]) => {
      const start = points[0] ?? from;
      if (!start) return;
      for (const place of places) {
        farthest = Math.max(farthest, away(start, place));
      }
    };
    /** Drawn all the way round, back to where it began. */
    const backAtStart = (to: Moved) => {
      const start = points[0] ?? from;
      const scale = picture.getBoundingClientRect().width / frame.width;
      return (
        !!start &&
        away(start, to.at) * scale <= CLOSES[by] &&
        farthest * scale > CLOSES[by] * 2
      );
    };

    const draw = (to: Moved) => {
      go(to);
      if (finger) showUnder(to, line.current?.end ?? '', frame);
    };
    const go = (to: Moved) => {
      from ??= to.at;
      const held = keys.shaping(to.keys);
      if (!to.dragged || looking) {
        if (byHand) return;
        const near = ready && fromFirst(to.client) <= CLOSES[by];
        aim(to.at, held, near);
        setCloses(near);
        return;
      }
      const follows = magnet.current;
      if (follows && !trail.length && (following || !held.alt)) {
        if (!following) {
          following = true;
          if (!started) follows.put(from);
        }
        follows.move(to.trail);
        went(to.trail);
        return;
      }
      if (!trail.length) {
        trail = [from];
        follows?.rest();
        line.current?.clear();
        line.current?.add(last ? [last, from] : [from]);
      }
      trail.push(...to.trail);
      line.current?.add(to.trail);
      went(to.trail);
    };
    const off = () => {
      clearTimeout(rest);
      fingerGone();
      pressing.current = false;
      if (magnet.current) magnet.current.rest();
      line.current?.clear();
      setCloses(false);
      useAreaTools.setState({ drawing: null });
    };
    const drop = (to: Moved, on: boolean) => {
      const { shift, alt } = keys.shaping(to.keys);
      const follows = magnet.current;
      if (follows && !trail.length && !alt) {
        // The line shown stays until the point is put at its end.
        fingerGone();
        pressing.current = false;
        setCloses(false);
        useAreaTools.setState({ drawing: null });
        dropAlong(follows, to);
        return;
      }
      off();
      if (trail.length) {
        const drawn = thinned(kept(trail), frame);
        if (byHand && !alt) {
          if (goesRound(drawn, frame)) {
            selectOutline(photoId, drawn, change.current, frame);
          }
          return;
        }
        add(drawn);
        if (backAtStart(to)) finishPieces(photoId);
        return;
      }
      if (byHand) {
        if (fresh && !on && !to.dragged) deselect(photoId);
        return;
      }
      const onFirst = started && fromFirst(to.client) <= CLOSES[by];
      if (onFirst || (started && again)) {
        const closed = finishPieces(photoId);
        tapped.current = { time, client: to.client, closed };
        return;
      }
      tapped.current = { time, client: to.client, closed: false };
      add(kept([cornerAt(to.at, shift)]));
    };
    /** Let go of with the magnetic lasso: a point there, or the way to the first closes it. */
    const dropAlong = (follows: Magnet, to: Moved) => {
      const finish = () => finishPieces(photoId);
      /** The way back to the first point, as shown, is the outline's too. */
      const close = () => {
        const start = piecesNow()[0]?.points[0];
        if (!start) return;
        follows.put(
          { x: start.x * frame.width, y: start.y * frame.height },
          { exact: true, put: finish },
        );
      };
      if (following && backAtStart(to)) {
        close();
        return;
      }
      if (!following && started && again) {
        follows.after(finish);
        return;
      }
      const onFirst =
        started && !following && fromFirst(to.client) <= CLOSES[by];
      if (onFirst) {
        tapped.current = { time, client: to.client, closed: ready };
        if (ready) close();
        return;
      }
      tapped.current = { time, client: to.client, closed: false };
      follows.put(to.at);
    };

    pressing.current = true;
    if (!started) useAreaTools.setState({ drawing: change.current });
    pressOnPhoto(event, {
      photoId,
      frame,
      slop: SLOP[by],
      pushes: fresh,
      knows: !byHand,
      draw,
      drop,
      off,
    });
  };

  const onHover = (now: Hover | null) => {
    if (pressing.current) return;
    if (!now || !last) {
      magnet.current?.rest();
      line.current?.clear();
      setCloses(false);
      return;
    }
    const near = ready && !!now.client && fromFirst(now.client) <= CLOSES.mouse;
    aim(now.at, keys.shaping(now.keys), near);
    setCloses(near);
  };

  const onEnter = (at: XY) => {
    const before = entered.current;
    // The same place again closes it, once it goes round something.
    if (before && before.x === at.x && before.y === at.y) {
      finishPieces(photoId);
      return;
    }
    entered.current = at;
    if (!pieces.length) change.current = useAreaTools.getState().change;
    if (magnet.current) magnet.current.put(at);
    else add(kept([at]));
  };

  return (
    <AreaSurface
      photoId={photoId}
      frame={frame}
      keys={keys}
      onPress={onPress}
      onHover={onHover}
      onEnter={onEnter}
    >
      <OnPicture frame={frame}>
        {points.length > 1 ? <DrawnLine d={linePath(points)} /> : null}
      </OnPicture>
      <OnPicture frame={frame} ref={within} />
      {points.length ? (
        <span
          aria-hidden="true"
          data-first-point={closes ? 'closes' : ''}
          data-points={points.length}
          data-pieces={pieces.length}
          style={{
            left: `${(points[0].x / frame.width) * 100}%`,
            top: `${(points[0].y / frame.height) * 100}%`,
          }}
          className={cn(
            'pointer-events-none absolute size-2.5 -translate-1/2 rounded-full bg-white shadow-[0_0_0_1.5px_black] pointer-coarse:size-4',
            closes && 'bg-brand shadow-[0_0_0_1.5px_white,0_0_0_3px_black]',
          )}
        />
      ) : null}
    </AreaSurface>
  );
}
