import { thinLine } from './line';

/*
 * The magnetic lasso as the hand goes: a line along the edge from the last
 * point to where the hand is, found anew as it moves, and points put by
 * themselves on what no longer changes of it. Its places are the picture's
 * pixels. Pure but for the finder it is given, so tests run it on their own.
 */

type XY = { x: number; y: number };

/** Finds the way along the edge: pixel by pixel, `from` and its end with it. */
export type FindWay = (ask: {
  from: XY | null;
  to: XY;
  /** `to` as it is, not on the strongest edge near it. */
  exact: boolean;
}) => Promise<{
  way: XY[];
  /** How far from a straight line it is looked for, in the picture's pixels. */
  reach: number;
  /** The picture's pixels to one of those it was looked for in. */
  pixel: number;
} | null>;

/**
 * A stretch is found within `reach` of the straight line. The hand gone
 * farther from it than this much of that went by a turn one stretch can't
 * follow: it is cut there, where it is `CUT` of it off.
 */
const BENT = 1;
const CUT = 0.6;
/** A found line bent this much of `reach` has no room left to follow the edge on: what is steady of it is settled. */
const FULL = 0.5;
/** So many finds in a row leave the beginning as it was before it is settled. */
const TIMES = 3;
/** What is settled is so long at least, and as much of what is steady stays loose (pixels it was looked for in): each is one Undo. */
const LEAST = 12;
/** A straight one is settled once it is this long. */
const LONG = 72;
/** What bends a found line less than this (the same pixels) is left out. */
const THIN = 0.75;

const away = (a: XY, b: XY) => Math.hypot(a.x - b.x, a.y - b.y);

/** How far `p` is from the straight line `a`–`b`. */
function off(p: XY, a: XY, b: XY) {
  const length = away(a, b);
  return length
    ? Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / length
    : away(p, a);
}

/** How far the places on the way are, at the most, from the straight line `from`–their last. */
function bend(from: XY, places: readonly XY[]) {
  const last = places[places.length - 1];
  let most = 0;
  for (const place of places) most = Math.max(most, off(place, from, last));
  return most;
}

/** How many places in a row, from the first, bend no more than `most`; one at the least. */
function straightish(from: XY, places: readonly XY[], most: number) {
  let good = 1;
  for (let count = 2; count <= places.length; count++) {
    if (bend(from, places.slice(0, count)) <= most) good = count;
    else if (count > good * 2) break;
  }
  return good;
}

const same = (a: XY | undefined, b: XY | undefined) =>
  !!a && !!b && a.x === b.x && a.y === b.y;

/** How much two ways from one place have in common, in pixels. */
function common(a: readonly XY[], b: readonly XY[]) {
  let count = 0;
  while (same(a[count], b[count])) count++;
  return count;
}

type Place = XY & {
  /** Pressed there: a point is put, and this is told. */
  put?: () => void;
  exact?: boolean;
};

export class Magnet {
  /** The last point put. */
  private from: XY | null = null;
  /** Where the hand has been since, the last where it is. */
  private trail: Place[] = [];
  private ways: XY[][] = [];
  private reach = 0;
  private running = false;
  /** The place the line shown goes to: found once. */
  private seen: Place | undefined;
  private waiting: (() => void)[] = [];
  /** Counts what makes an answer on its way of no use: points taken back, a stop. */
  private turn = 0;

  constructor(
    private readonly find: FindWay,
    private readonly hears: {
      /** The line from the last point to the hand; null: none. */
      shown: (line: XY[] | null) => void;
      /** One more stretch of the outline, on from its end. */
      settled: (points: XY[]) => void;
    },
  ) {}

  /** The outline ends here now, whoever made it so (Undo, a stretch by hand); null: there is none. */
  startAt(from: XY | null) {
    // Its own last stretch, come back from the tool's state.
    if (from && this.from && away(from, this.from) < 1e-3) return;
    if (!from && !this.from) return;
    this.from = from;
    this.turn++;
    this.trail = [];
    this.ways = [];
    this.waiting = [];
    this.hears.shown(null);
  }

  /** Looked for another way (the options, the photo): found again where the hand is. */
  again() {
    this.turn++;
    this.ways = [];
    this.seen = undefined;
    void this.run();
  }

  /** The hand is off the photo, or draws another way: the way to it goes, and no point pressed. */
  rest() {
    let pressed = this.trail.length;
    while (pressed && !this.trail[pressed - 1].put) pressed--;
    this.trail = this.trail.slice(0, pressed);
    if (pressed) return;
    this.turn++;
    this.ways = [];
    this.hears.shown(null);
  }

  /** The hand went by these places. */
  move(places: readonly XY[]) {
    // On from a point pressed that is still being put, too.
    if (!this.from && !this.trail.length) return;
    for (const { x, y } of places) {
      if (!same(this.trail.at(-1), { x, y })) this.trail.push({ x, y });
    }
    void this.run();
  }

  /** The next point would be put on this very place: the way there is shown. */
  aim(at: XY) {
    if (!this.from && !this.trail.length) return;
    const { x, y } = at;
    const last = this.trail.at(-1);
    if (!last?.exact || !same(last, at)) this.trail.push({ x, y, exact: true });
    void this.run();
  }

  /** Told once every point pressed so far is put. */
  after(done: () => void) {
    if (this.trail.some(({ put }) => put)) this.waiting.push(done);
    else done();
  }

  /** A point is put here, on the edge near it unless `exact`; `put` hears it is, after its stretch. */
  put(at: XY, { exact = false, put = () => {} } = {}) {
    this.trail.push({ ...at, exact, put });
    void this.run();
  }

  private async run() {
    if (this.running) return;
    this.running = true;
    try {
      while (this.trail.length && this.trail.at(-1) !== this.seen) {
        this.seen = await this.step();
      }
    } finally {
      this.running = false;
    }
    if (this.trail.some(({ put }) => put)) return;
    for (const done of this.waiting.splice(0)) done();
  }

  /** The next stretch, found; the place it was shown to, when it isn't settled. */
  private async step(): Promise<Place | undefined> {
    const { from, turn } = this;
    const pressed = this.trail.findIndex(({ put }) => put);
    const ahead = pressed < 0 ? this.trail : this.trail.slice(0, pressed + 1);
    // The hand turned more than one stretch can follow: up to where it did.
    let count = ahead.length;
    if (from && this.reach && bend(from, ahead) > this.reach * BENT) {
      count = straightish(from, ahead, this.reach * CUT);
    }
    const cut = count < ahead.length;
    const to = ahead[count - 1];
    const found = await this.find({ from, to, exact: !!to.exact });
    if (turn !== this.turn) return undefined;
    if (!found?.way.length) {
      // Nothing to look in: a point pressed is put where it was, straight on.
      this.trail.splice(0, count);
      const end = { x: to.x, y: to.y };
      if (to.put) this.settle(from ? [from, end] : [end], 1);
      to.put?.();
      return undefined;
    }
    const { way, reach, pixel } = found;
    if (this.reach !== reach) {
      this.reach = reach;
      // The first time it isn't known before: looked at again by it.
      if (from && !cut && bend(from, ahead) > reach * BENT) return undefined;
    }
    if (to.put || cut) {
      this.trail.splice(0, count);
      this.settle(way, pixel);
      to.put?.();
      return undefined;
    }
    this.hears.shown(thinLine(way, THIN * pixel));
    this.settleSteady(way, pixel);
    return to;
  }

  /**
   * What was found is the outline's from now on; `rest`: the line on from
   * there to the hand, straight until it is found.
   */
  private settle(way: XY[], pixel: number, rest?: XY[]) {
    const { x, y } = way[way.length - 1];
    const end = { x, y };
    const line = thinLine(way, THIN * pixel);
    // The place before is the outline's last point already.
    const points = this.from ? line.slice(1) : line;
    this.from = end;
    this.ways = [];
    const hand = this.trail.at(-1);
    this.hears.shown(rest ?? (hand ? [end, { x: hand.x, y: hand.y }] : null));
    if (points.length) this.hears.settled(points);
  }

  /** The beginning that the last finds left as it was, once it is long enough. */
  private settleSteady(way: XY[], pixel: number) {
    const steady = Math.min(
      way.length,
      ...this.ways.map((each) => common(each, way)),
    );
    const times = this.ways.length + 1;
    this.ways = [...this.ways, way].slice(1 - TIMES);
    if (times < TIMES || !this.from) return;
    if (steady < LONG && bend(this.from, way) < this.reach * FULL) return;
    const loose = Math.max(LEAST, Math.ceil((way.length - steady) / 2));
    if (steady - loose < LEAST) return;
    const keep = way.slice(0, steady - loose);
    const end = keep[keep.length - 1];
    // The hand's places on from there.
    let near = 0;
    for (let i = 1; i < this.trail.length; i++) {
      if (away(this.trail[i], end) < away(this.trail[near], end)) near = i;
    }
    this.trail = this.trail.slice(Math.min(near + 1, this.trail.length - 1));
    this.settle(
      keep,
      pixel,
      thinLine(way.slice(keep.length - 1), THIN * pixel),
    );
  }
}
