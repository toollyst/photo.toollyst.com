import {
  addGuides,
  allGuides,
  guideAngle,
  guidePlace,
  moveGuide,
  type PlacedGuide,
  type PlacedSlant,
  removeGuides,
  setGuide,
  setRulerZero,
} from '@photo/doc';
import {
  follow,
  goesFree,
  layerFrame,
  type Photo,
  type RulerPress,
  setStageAids,
  shownScene,
  usePhotoStore,
  useStageAids,
} from '@photo/editor';
import {
  ontoSlant,
  rulerStep,
  type Size,
  type Slant,
  type SnapScene,
  snapPoint,
} from '@photo/engine';
import { create } from 'zustand';
import { lengthsOf } from '../../../shared/lib/lengths';
import { pixelAt, type XY } from '../../../shared/lib/stage/drag-on-stage';

/*
 * A guide in a hand: pulled out of a ruler, taken by its mark there or by
 * its line, put where it lands, and taken away by going back to a ruler.
 * Nothing of the photo changes until it is let go, which is one undo.
 */

/** How far a press goes before it is a drag, in CSS px. */
const SLOP = 3;
/** Screen px a guide lands from, and from how far its line is taken: by a mouse, by a finger. */
const SNAP = 6;
const REACH = { fine: 4, coarse: 14 };

type InHand = {
  photoId: string;
  /** The guide; none while a new one is pulled out, or the zero of the rulers. */
  id: string | null;
  axis: 'x' | 'y' | 'both';
  /** The line it is now, on a slant or being turned. */
  line?: Slant;
  /** Where it is, in the picture's pixels. */
  at: XY;
  /** Over a ruler: let go of there, it is no more. */
  away: boolean;
  /** Dragged now; else pressed, to be set by its number. */
  moving: boolean;
};

export const useGuideHand = create<{ hand: InHand | null }>(() => ({
  hand: null,
}));

const take = (hand: InHand | null) => useGuideHand.setState({ hand });
export const letGuideGo = () => take(null);

/** The guide a person pressed on the photo, to be set by its number there. */
export const useGuideInHand = (photoId: string) =>
  useGuideHand((s) => (s.hand?.photoId === photoId ? s.hand : null));

const stageOf = (part: Element) => part.closest('[data-stage]');
const pictureOn = (part: Element) =>
  stageOf(part)?.querySelector('[data-photo-shown]') ?? null;

/** Whether a place on the screen is on a ruler, or off the stage. */
function isAway(part: Element, axis: 'x' | 'y', { x, y }: XY) {
  const stage = stageOf(part)?.getBoundingClientRect();
  if (!stage) return true;
  const ruler = stageOf(part)
    ?.querySelector(`[data-ruler="${axis === 'x' ? 'y' : 'x'}"]`)
    ?.getBoundingClientRect();
  return axis === 'x'
    ? x < (ruler?.right ?? stage.left) || x > stage.right
    : y < (ruler?.bottom ?? stage.top) || y > stage.bottom;
}

/** Where a guide lands: an edge or a middle of what is there, with ⇧ a mark of the ruler; else a whole pixel. */
function landing(
  photo: Photo,
  frame: Size,
  scale: number,
): (axis: 'x' | 'y', at: number, keys: PointerEvent) => number {
  const scene: SnapScene | null = shownScene(photo, frame);
  return (axis, at, keys) => {
    if (keys.shiftKey) {
      const { unit, pixels, show } = lengthsOf(photo, frame, axis, {
        place: true,
      });
      const step = rulerStep({
        unit,
        ppi: photo.layout?.ppi,
        length: axis === 'x' ? frame.width : frame.height,
        scale,
        offset: 0,
        from: 0,
        to: 0,
      });
      const every = step ? step.value / step.cuts : 1;
      return pixels(Math.round(show(at) / every) * every);
    }
    if (scene && !goesFree(keys)) {
      const { [axis === 'x' ? 'dx' : 'dy']: by } = snapPoint(
        { x: at, y: at },
        { ...scene, guides: [], slants: [] },
        SNAP / scale,
      );
      if (by) return at + by;
    }
    return Math.round(at);
  };
}

/** Follows a guide with the hand from the press on: a new one (`id` null), or one there is. */
function carry(
  photo: Photo,
  event: React.PointerEvent<HTMLElement>,
  {
    id,
    axis: begun,
    at: was,
  }: { id: string | null; axis: 'x' | 'y'; at?: number },
) {
  const part = event.currentTarget;
  const picture = pictureOn(part);
  const frame = layerFrame(photo);
  if (!picture) return;
  const box = picture.getBoundingClientRect();
  const land = landing(photo, frame, box.width / frame.width);
  let hand: InHand | null = null;
  const put = (e: PointerEvent, moving: boolean) => {
    const client = { x: e.clientX, y: e.clientY };
    // ⌥ while it is pulled out: the other way.
    const axis = id || !e.altKey ? begun : begun === 'x' ? 'y' : 'x';
    const over = pixelAt(picture.getBoundingClientRect(), frame, client);
    const at = moving || was === undefined ? land(axis, over[axis], e) : was;
    hand = {
      photoId: photo.id,
      id,
      axis,
      at: { ...over, [axis]: at },
      away: moving && isAway(part, axis, client),
      moving,
    };
    take(hand);
  };
  if (useStageAids.getState().locked && id) {
    put(event.nativeEvent, false);
    return;
  }
  // What is made is made where it can be seen.
  if (!useStageAids.getState().guides) setStageAids({ guides: true });
  letGuideGo();
  follow(event, {
    of: [],
    slop: SLOP,
    move: (e) => put(e, true),
    end: (done, went) => {
      const last = hand;
      take(null);
      if (!done) return;
      const { edit } = usePhotoStore.getState();
      if (!went) {
        if (id) put(event.nativeEvent, false);
        return;
      }
      if (!last || last.axis === 'both') return;
      const { axis, at, away } = last;
      edit<unknown>(photo.id, (now) =>
        id
          ? away
            ? removeGuides(now, [id])
            : moveGuide(now, id, at[axis])
          : away
            ? null
            : addGuides(now, [{ axis, at: at[axis] }]),
      );
    },
  });
}

/** A guide's line, through where it crosses the middle of the canvas. */
const lineOf = (guide: PlacedGuide | PlacedSlant, frame: Size): Slant =>
  'angle' in guide
    ? guide
    : { ...guidePlace(guide, frame).through, angle: guideAngle(guide) };

/** Where on a line a place is nearest. */
const onLine = (at: XY, line: Slant): XY => {
  const by = ontoSlant(at, line);
  return { x: at.x + by.x, y: at.y + by.y };
};

/** Follows a guide on a slant from the press on: it goes with the hand as it is turned. */
function carrySlant(
  photo: Photo,
  event: React.PointerEvent<HTMLElement>,
  guide: PlacedSlant,
) {
  const part = event.currentTarget;
  const picture = pictureOn(part);
  const frame = layerFrame(photo);
  if (!picture) return;
  const placeOf = (e: { clientX: number; clientY: number }) =>
    pixelAt(picture.getBoundingClientRect(), frame, {
      x: e.clientX,
      y: e.clientY,
    });
  const from = placeOf(event);
  const press = (at: XY, line: Slant, away: boolean, moving: boolean) =>
    take({
      photoId: photo.id,
      id: guide.id,
      axis: 'both',
      at,
      line,
      away,
      moving,
    });
  letGuideGo();
  if (useStageAids.getState().locked) {
    press(onLine(from, guide), guide, false, false);
    return;
  }
  let last: { line: Slant; away: boolean } | null = null;
  follow(event, {
    of: [],
    slop: SLOP,
    move: (e) => {
      const at = placeOf(e);
      const client = { x: e.clientX, y: e.clientY };
      const line = {
        x: guide.x + at.x - from.x,
        y: guide.y + at.y - from.y,
        angle: guide.angle,
      };
      const away = isAway(part, 'x', client) || isAway(part, 'y', client);
      last = { line, away };
      press(at, line, away, true);
    },
    end: (done, went) => {
      const to = last;
      take(null);
      if (!done) return;
      if (!went) return press(onLine(from, guide), guide, false, false);
      if (!to) return;
      usePhotoStore
        .getState()
        .edit(photo.id, (now) =>
          to.away
            ? removeGuides(now, [guide.id])
            : setGuide(
                now,
                guide.id,
                to.line,
                guide.angle,
                crypto.randomUUID(),
              ),
        );
    },
  });
}

/** Degrees ⇧ turns a guide by, and from how near it turns to level, upright and half way by itself. */
const TURNS = { by: 15, near: 1.5 };

/** Turns the guide in hand about where it was pressed, by the handle on it. */
export function turnGuide(
  photo: Photo,
  event: React.PointerEvent<HTMLElement>,
) {
  const { hand } = useGuideHand.getState();
  const guide = allGuides(photo).find(({ id }) => id === hand?.id);
  const picture = pictureOn(event.currentTarget);
  if (!hand || !guide || !picture) return;
  const frame = layerFrame(photo);
  const about = onLine(hand.at, lineOf(guide, frame));
  const key = crypto.randomUUID();
  let angle = guideAngle(guide);
  follow(event, {
    of: [],
    slop: 0,
    move: (e) => {
      const at = pixelAt(picture.getBoundingClientRect(), frame, {
        x: e.clientX,
        y: e.clientY,
      });
      const free = (Math.atan2(at.y - about.y, at.x - about.x) * 180) / Math.PI;
      const near = Math.round(free / 45) * 45;
      angle = e.shiftKey
        ? Math.round(free / TURNS.by) * TURNS.by
        : !goesFree(e) && Math.abs(free - near) <= TURNS.near
          ? near
          : Math.round(free * 10) / 10;
      take({ ...hand, at: about, line: { ...about, angle }, moving: true });
    },
    end: (done, went) => {
      if (done && went) {
        usePhotoStore
          .getState()
          .edit(photo.id, (now) => setGuide(now, guide.id, about, angle, key));
      }
      take({ ...hand, at: about, line: undefined, moving: false });
    },
  });
}

/** Pulls the rulers' zero out of their corner. */
function carryZero(photo: Photo, event: React.PointerEvent<HTMLElement>) {
  const picture = pictureOn(event.currentTarget);
  const frame = layerFrame(photo);
  if (!picture) return;
  const land = landing(
    photo,
    frame,
    picture.getBoundingClientRect().width / frame.width,
  );
  let at: XY | null = null;
  letGuideGo();
  follow(event, {
    of: [],
    slop: SLOP,
    move: (e) => {
      const over = pixelAt(picture.getBoundingClientRect(), frame, {
        x: e.clientX,
        y: e.clientY,
      });
      at = { x: land('x', over.x, e), y: land('y', over.y, e) };
      take({
        photoId: photo.id,
        id: null,
        axis: 'both',
        at,
        away: false,
        moving: true,
      });
    },
    end: (done) => {
      take(null);
      const to = at;
      if (done && to) {
        usePhotoStore.getState().edit(photo.id, (now) => setRulerZero(now, to));
      }
    },
  });
}

/** A press on the rulers. */
export function pressRulers(
  photo: Photo,
  on: RulerPress,
  event: React.PointerEvent<HTMLElement>,
) {
  if (on === 'corner') carryZero(photo, event);
  else if (typeof on === 'string') {
    carry(photo, event, { id: null, axis: on === 'top' ? 'y' : 'x' });
  } else carry(photo, event, on);
}

/** The guide nearest a place on the screen, near enough to be taken by its line. */
export function guideNear(
  photo: Photo,
  picture: Element,
  client: XY,
  coarse: boolean,
): PlacedGuide | PlacedSlant | null {
  const { guides: shown, locked, rulers } = useStageAids.getState();
  const guides = allGuides(photo);
  // A finger is as wide as what it meant to press beside it.
  if (!shown || locked || !guides.length || (coarse && !rulers)) return null;
  const frame = layerFrame(photo);
  const box = picture.getBoundingClientRect();
  const over = pixelAt(box, frame, client);
  let reach = (coarse ? REACH.coarse : REACH.fine) * (frame.width / box.width);
  let near: PlacedGuide | PlacedSlant | null = null;
  for (const guide of guides) {
    const by = ontoSlant(over, lineOf(guide, frame));
    const far = Math.hypot(by.x, by.y);
    if (far > reach) continue;
    reach = far;
    near = guide;
  }
  return near;
}

/** A press where no layer is: takes the guide whose line it is on, if there is one. */
export function grabGuide(
  photo: Photo,
  event: React.PointerEvent<HTMLElement>,
): boolean {
  if (event.button !== 0) return false;
  letGuideGo();
  const picture = pictureOn(event.currentTarget);
  const guide =
    picture &&
    guideNear(
      photo,
      picture,
      { x: event.clientX, y: event.clientY },
      event.pointerType === 'touch',
    );
  if (!guide) return false;
  event.preventDefault();
  if ('axis' in guide) carry(photo, event, guide);
  else carrySlant(photo, event, guide);
  return true;
}
