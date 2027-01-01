'use client';

import {
  flatAt,
  follow,
  layerFrame,
  selectOne,
  usePhotoStore,
} from '@photo/editor';
import {
  addPoint,
  bendSegment,
  isStraight,
  type PathData,
  type PathPlaceAt,
  type PathPoint,
  segmentCount,
  shiftPoints,
  type Touch,
  withHandle,
} from '@photo/engine';
import {
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  useMemo,
  useState,
} from 'react';
import { toEighth } from '../../../shared/lib/eighths';
import { pathD } from '../../../shared/lib/path-svg';
import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { pressAt } from '../../../shared/lib/stage/reach';
import {
  type Line,
  lineUnder,
  useLine,
} from '../../../shared/model/tools/photo-line';
import { OnPicture } from '../../../shared/ui/stage/drawn-line';
import { fingerGone, showUnder } from '../../../shared/ui/stage/finger-loupe';
import { TouchMark } from '../../../shared/ui/stage/touch-mark';
import {
  type Hit,
  hitOn,
  isAmong,
  placesIn,
  pointIn,
  samePlace,
  shownHandles,
} from '../lib/hit';
import { land, landingOf, touchOf } from '../lib/landing';
import { Twice } from '../lib/twice';
import { usePathOptions } from '../model/options';
import {
  letPointsGo,
  pickPoints,
  putLine,
  turnPoint,
  usePickedOf,
} from '../model/points';
import { PathMarks } from './path-marks';

const PIXELS = { width: 1, height: 1 };

/** The points beside one that a straight line goes to. */
function straightTo(path: PathData, { subpath, point }: PathPlaceAt) {
  const own = path[subpath];
  if (!own) return [];
  const count = segmentCount(own);
  const before = own.closed && !point ? count - 1 : point - 1;
  return [
    ...(before >= 0 && isStraight(own, before) ? [own.points[before]] : []),
    ...(point < count && isStraight(own, point)
      ? [own.points[(point + 1) % own.points.length]]
      : []),
  ];
}

const withPoint = (
  path: PathData,
  place: PathPlaceAt,
  change: (point: PathPoint) => PathPoint,
): PathData =>
  path.map((subpath, s) =>
    s === place.subpath
      ? {
          ...subpath,
          points: subpath.points.map((each, p) =>
            p === place.point ? change(each) : each,
          ),
        }
      : subpath,
  );

/** Whether a place is in the box from `a` to `b`. */
const isBetween = ({ x, y }: XY, a: XY, b: XY) =>
  x >= Math.min(a.x, b.x) &&
  x <= Math.max(a.x, b.x) &&
  y >= Math.min(a.y, b.y) &&
  y <= Math.max(a.y, b.y);

/**
 * The points of the path or shape selected, under a hand: a press on one
 * picks it (⇧: besides the others) and a drag moves all that are picked; a
 * handle bends the line; a press on the line puts a point there and a drag
 * bends it; ⌥, or a second press, makes a corner smooth and a smooth point
 * a corner. A drag off it picks what it goes round, and a press off it lets
 * go, or takes the path that is there. Each is one undo.
 */
export function usePointPress(photoId: string): {
  line: Line | null;
  picked: readonly PathPlaceAt[];
  press: (event: ReactPointerEvent<HTMLElement>) => void;
  /** What is under the mouse. */
  under: (at: XY, reach: number) => Hit | null;
  /** The line, its points and what a drag goes round. */
  marks: ReactNode;
} {
  const line = useLine(photoId);
  const picked = usePickedOf(line);
  const handles = useMemo(
    () => (line ? shownHandles(line.path, picked) : []),
    [line, picked],
  );
  const [twice] = useState(() => new Twice());
  const [round, setRound] = useState<{ from: XY; to: XY } | null>(null);
  const [touch, setTouch] = useState<Touch | null>(null);

  const press = (event: ReactPointerEvent<HTMLElement>) => {
    const photo = usePhotoStore.getState().photos[photoId];
    if (!photo) return;
    const frame = line?.frame ?? layerFrame(photo);
    const {
      at: from,
      place,
      reach,
      lands,
      finger,
      slop,
    } = pressAt(event, frame);
    const options = usePathOptions.getState();
    const more = event.shiftKey || options.several;
    const again = twice.press(event);
    const hit = line && hitOn(line.path, from, reach, handles);

    /** What a drag has made of the line, from as it was when pressed. */
    let own = line;
    const put = (path: PathData | null, label?: string) => {
      if (!own || !path) return;
      const id = putLine(photoId, own, path, { label });
      if (id) own = { ...own, stepId: id };
      return id;
    };
    const drag = (
      move: (
        hand: XY,
        keys: { shift: boolean; alt: boolean },
      ) => PathData | null,
      still?: () => void,
    ) => {
      /** ⌥ was held: a handle goes alone from then on, let go of first or not. */
      let { alone } = options;
      follow(event, {
        of: [],
        slop,
        move: (e) => {
          alone ||= e.altKey;
          const hand = place(e);
          const path = move(hand, {
            shift: e.shiftKey || options.eighths,
            alt: alone,
          });
          put(path);
          if (finger && path) {
            const client = flatAt(e);
            const keys = { shift: e.shiftKey, alt: e.altKey };
            const now = { at: hand, client, keys, trail: [] };
            showUnder(
              { ...now, dragged: true, space: false },
              pathD(path),
              frame,
            );
          }
        },
        end: (done, moved) => {
          fingerGone();
          setTouch(null);
          if (moved) twice.forget();
          else if (done) still?.();
        },
      });
    };

    if (!line || !hit) {
      let last = from;
      follow(event, {
        of: [],
        slop,
        move: (e) => {
          last = place(e);
          setRound({ from, to: last });
        },
        end: (done, moved) => {
          setRound(null);
          if (!done) return;
          if (!moved) {
            const other = lineUnder(photoId, from, reach, true);
            if (other && other !== line?.stepId) {
              selectOne(photoId, { kind: 'step', stepId: other });
            }
            if (other || !more) letPointsGo();
            return;
          }
          if (!line) return;
          const inside = placesIn(line.path).filter((each) => {
            const point = pointIn(line.path, each);
            return !!point && isBetween(point, from, last);
          });
          pickPoints(line.stepId, [
            ...(more ? picked : []),
            ...inside.filter((each) => !more || !isAmong(picked, each)),
          ]);
        },
      });
      return;
    }

    const { path, stepId } = line;
    if (hit.kind === 'point') {
      const point = pointIn(path, hit.place);
      if (!point) return;
      if (event.altKey || (again && !more)) {
        // Picked first: a shape becomes a path, which its points go with.
        if (!isAmong(picked, hit.place)) pickPoints(stepId, [hit.place]);
        turnPoint(photoId, line, hit.place);
        return;
      }
      const was = isAmong(picked, hit.place);
      if (more && was) {
        pickPoints(
          stepId,
          picked.filter((each) => !samePlace(each, hit.place)),
        );
        return;
      }
      const taken = was ? picked : [...(more ? picked : []), hit.place];
      pickPoints(stepId, taken);
      const landing = landingOf(photo, frame, stepId);
      const beside = taken.length === 1 ? straightTo(path, hit.place) : [];
      drag(
        (hand, { shift }) => {
          const to = {
            x: point.x + hand.x - from.x,
            y: point.y + hand.y - from.y,
          };
          const goal = shift
            ? toEighth(point, to, PIXELS)
            : land(to, landing, lands, beside);
          setTouch(touchOf(goal));
          return shiftPoints(path, taken, goal.x - point.x, goal.y - point.y);
        },
        // One of several, pressed alone.
        () => {
          if (was && !more) pickPoints(own?.stepId ?? stepId, [hit.place]);
        },
      );
      return;
    }
    if (hit.kind === 'handle') {
      drag((hand, { shift, alt }) =>
        withPoint(path, hit.place, (point) =>
          withHandle(
            point,
            hit.part,
            shift ? toEighth(point, hand, PIXELS) : hand,
            alt,
          ),
        ),
      );
      return;
    }
    drag(
      (hand) => bendSegment(path, hit.subpath, hit.segment, hit.t, hand),
      () => {
        const added = addPoint(path, hit.subpath, hit.segment, hit.t);
        const id = put(added, 'Add point');
        if (id) {
          pickPoints(id, [{ subpath: hit.subpath, point: hit.segment + 1 }]);
        }
      },
    );
  };

  const box = round && {
    x: Math.min(round.from.x, round.to.x),
    y: Math.min(round.from.y, round.to.y),
    width: Math.abs(round.to.x - round.from.x),
    height: Math.abs(round.to.y - round.from.y),
  };
  return {
    line,
    picked,
    press,
    under: (at, reach) => line && hitOn(line.path, at, reach, handles),
    marks: line ? (
      <>
        <PathMarks
          path={line.path}
          frame={line.frame}
          picked={picked}
          handles={handles}
        />
        <TouchMark touch={touch} frame={line.frame} />
        {box ? (
          <OnPicture frame={line.frame}>
            <rect
              {...box}
              className="fill-brand/10 stroke-brand [vector-effect:non-scaling-stroke]"
            />
          </OnPicture>
        ) : null}
      </>
    ) : null,
  };
}
