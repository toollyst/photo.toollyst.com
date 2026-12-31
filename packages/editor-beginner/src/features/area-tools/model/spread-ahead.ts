import {
  aimedAt,
  areaBytes,
  maskHeld,
  strokeGround,
  usePhotoStore,
} from '@photo/editor';
import {
  type Area,
  type KeptAnswer,
  renderEngine,
  type Size,
  type Stroke,
  sameData,
} from '@photo/engine';
import { useShownEdge } from '../../../shared/model/stage/shown-edge';
import { paint, usePainted } from '../../../shared/model/tools/painted';
import { saysOf } from './reading';

/** What a stroke goes on, as the selection worker has it. */
type Ground = {
  /** What is selected but for the strokes before it, and that as a mask. */
  area: Area | null;
  mask: KeptAnswer | null;
  strokes: Stroke[];
  /** Which mask, and which strokes on it. */
  name: string;
};

/** What a stroke on that is painted from. */
const paintOf = ({ name, mask, strokes }: Ground, stroke: Stroke) => ({
  kind: 'spread' as const,
  name,
  under: mask?.id ?? null,
  before: strokes,
  stroke,
});

/** What was let go of is shown this long (ms) at the most, when its line never comes. */
const LONGEST = 8000;

/** Counts masks and strokes, so each has a name of its own. */
let named = 0;

/**
 * Paints what a stroke rubbed over the photo selects while it is under the
 * hand, by what it is found by once let go of: the photo's pixels and what
 * is selected before it, both kept by the selection worker. Let go of, it
 * stays until the line round what it selected is there.
 */
export class SpreadAhead {
  private ground: Ground | null = null;
  /** The masks being drawn, one after another. */
  private turn: Promise<unknown> = Promise.resolve();
  private stroke: Stroke | null = null;
  /** Counts strokes: what was asked for one says nothing of the next. */
  private strokes = 0;
  private moves = 0;
  /** What the stroke takes shows: until it does, what was painted is seen. */
  private seen = false;
  private closed = false;

  constructor(
    private readonly photoId: string,
    private readonly size: () => Size,
    /** Shows a stroke as it was painted, or nothing of it. */
    private readonly tint: (stroke: Stroke | null) => void,
  ) {}

  /** Has what a stroke that begins now goes on ready: the mask of what is selected takes a moment. */
  prepare(stroke: Stroke) {
    this.turn = this.turn
      .then(() => this.groundOf(stroke))
      .catch((error: unknown) => console.warn(error));
  }

  /** The photo's cells round a brush that is there now are made ready. */
  near(stroke: Stroke) {
    const kept = saysOf(this.photoId, 'color')?.kept;
    if (kept) renderEngine.selections.spreadReady(kept, stroke);
  }

  /** A stroke goes on under the hand. */
  async to(stroke: Stroke) {
    const first = !this.stroke;
    this.stroke = stroke;
    if (first) this.seen = false;
    if (!this.seen) this.tint(stroke);
    if (!first) return this.look();
    this.strokes += 1;
    const { strokes } = this;
    const before = this.ground;
    this.ground = null;
    const ground = this.turn.then(() => this.groundOf(stroke, before));
    this.turn = ground.catch((error: unknown) => console.warn(error));
    const made = await ground.catch(() => null);
    if (made && this.strokes === strokes && this.stroke) this.show(made);
  }

  /** Shows what the stroke under the hand takes, once the photo is read. */
  look() {
    if (this.ground && this.stroke) this.show(this.ground);
  }

  /** What the stroke under the hand takes, as it is let go of; undefined when that isn't known here. */
  found() {
    const { ground, stroke, photoId } = this;
    const reading = saysOf(photoId, 'color');
    return ground && stroke && reading?.kept
      ? renderEngine.selections.spreadLaid(
          reading.kept,
          paintOf(ground, stroke),
        )
      : undefined;
  }

  /** Called off: nothing of it shows. */
  off() {
    this.stroke = null;
    this.hide();
  }

  /** Let go of; `made`: once what it does is done. It shows until its line does. */
  async drop(made: Promise<unknown>) {
    this.stroke = null;
    const { strokes, photoId } = this;
    const mine = () => !this.closed && this.strokes === strokes;
    await made.catch(() => undefined);
    if (!mine()) return;
    if (!maskHeld(photoId)) {
      await new Promise<void>((resolve) => {
        const over = () => {
          clearTimeout(late);
          stop();
          resolve();
        };
        const late = setTimeout(over, LONGEST);
        const look = () => {
          const area = usePhotoStore.getState().photos[photoId]?.area;
          if (area === useShownEdge.getState().round[photoId]) over();
        };
        const stop = useShownEdge.subscribe(look);
        look();
      });
    }
    if (mine()) this.hide();
  }

  close() {
    this.closed = true;
    this.hide();
    this.letGo(this.ground);
    this.ground = null;
  }

  private hide() {
    this.tint(null);
    if (usePainted.getState().now?.photoId === this.photoId) paint(null);
  }

  private letGo(ground: Ground | null) {
    if (ground?.mask) renderEngine.selections.letAnswerGo(ground.mask);
  }

  /** What a stroke goes on, its mask drawn when it isn't the one from before. */
  private async groundOf(
    stroke: Stroke,
    before: Ground | null = this.ground,
  ): Promise<Ground | null> {
    const { photoId } = this;
    const photo = aimedAt(photoId);
    const on = strokeGround(photoId, stroke);
    if (this.closed || !photo || !on) {
      this.letGo(before);
      this.ground = null;
      return null;
    }
    const same = before && sameData(before.area, on.under);
    if (same) {
      named += 1;
      this.ground = sameData(before.strokes, on.strokes)
        ? before
        : {
            ...before,
            strokes: on.strokes,
            name: `${before.name.split(' ')[0]} ${named}`,
          };
      return this.ground;
    }
    this.letGo(before);
    this.ground = null;
    const bytes =
      on.under && (await areaBytes(photoId, { ...photo, area: on.under }));
    if (this.closed) return null;
    named += 1;
    this.ground = {
      area: on.under,
      mask:
        bytes && renderEngine.selections.keepAnswer({ kind: 'mask', ...bytes }),
      strokes: on.strokes,
      name: `${named} ${named}`,
    };
    return this.ground;
  }

  private show(ground: Ground) {
    const { photoId, stroke, strokes } = this;
    const kept = saysOf(photoId, 'color')?.kept;
    if (this.closed || !stroke || !kept) return;
    this.moves += 1;
    paint({
      photoId,
      answer: kept,
      what: paintOf(ground, stroke),
      size: this.size(),
      name: `${kept.id} ${ground.name} ${this.moves}`,
      shown: () => {
        if (this.seen || this.strokes !== strokes) return;
        this.seen = true;
        this.tint(null);
      },
    });
  }
}
