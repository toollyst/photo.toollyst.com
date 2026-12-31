import { paintedOn, strokesOn } from '@photo/doc';
import { usePhotoStore } from '@photo/editor';
import {
  type Area,
  type PaintedStroke,
  renderEngine,
  type Size,
  type Stroke,
  type StrokeOnScreen,
} from '@photo/engine';

import {
  type Inside,
  insideFor,
  insideNow,
} from '../../../shared/model/tools/inside';
import {
  type PaintedView,
  paintLive,
  shownPart,
  strokesPlaced,
} from '../../../shared/model/tools/strokes';
import { allOver, onAllOver } from './all-over';
import { beneathIn } from './beneath';
import { paintableNow } from './clear';
import { mixes, wetIn } from './wet';

/*
 * The stroke under the hand as the photo will have it: painted by the
 * engine's brush worker with the very dabs it will be drawn with, at the
 * screen's own pixels, and laid over the stage.
 */

/** So much of the stage each way past it is painted too, for a photo moved under the hand. */
const PAST = 0.5;

const viewOf = (view: PaintedView, own: Size) => {
  const [x, y] = [view.width * PAST, view.height * PAST].map(Math.round);
  return {
    own,
    photo: {
      width: own.width * view.scaleX,
      height: own.height * view.scaleY,
    },
    left: view.left + x,
    top: view.top + y,
    width: view.width + 2 * x,
    height: view.height + 2 * y,
  };
};

/** How wide the dabs of a stroke get, of its size. */
const widest = ({ brush }: Stroke) => 1 + (3 * (brush?.tilt ?? 0)) / 100;

export class LivePaint {
  private painted: PaintedStroke | null = null;
  /** Worked out anew for another view: shown once it is there. */
  private next: PaintedStroke | null = null;
  private view: PaintedView | null = null;
  private stroke: Stroke | null = null;
  private over = false;
  /** The photo painted all over like it, where its paint alone isn't what it shows. */
  private picture: ReturnType<typeof allOver>;
  private readonly unhear: () => void;
  private readonly seed: number;
  /** What was selected as it began, for the stroke to stay inside of. */
  readonly selected: Area | null;
  /** That, once it is drawn: undefined until then. */
  private inside: Inside | undefined;
  /** Where its layer has something, when what is clear of it is locked. */
  private readonly onto: ReturnType<typeof paintableNow>;

  constructor(
    private readonly photoId: string,
    private readonly frame: Size,
  ) {
    const photo = usePhotoStore.getState().photos[photoId];
    this.seed = photo ? strokesOn(paintedOn(photo)).length + 1 : 1;
    this.selected = insideNow(photo?.area);
    const inside = this.selected && insideFor(photoId, this.selected);
    if (inside && 'inside' in inside) this.inside = inside.inside;
    else if (inside) {
      inside.then(
        (made) => {
          this.inside = made;
          if (!this.over) this.show();
        },
        () => {},
      );
    }
    this.onto = photo ? paintableNow(photo, this.selected) : null;
    if (this.onto && this.onto.now === undefined) {
      this.onto.cover.then(
        () => {
          if (!this.over) this.show();
        },
        () => {},
      );
    }
    this.unhear = onAllOver((id) => {
      if (id !== photoId || this.over) return;
      this.look();
      this.show();
    });
  }

  private look() {
    const { stroke, view, frame } = this;
    // What a mixer brush lays is its own color by the time it is there.
    if (!stroke || !view || mixes(stroke)) return;
    const long = Math.max(
      frame.width * view.scaleX,
      frame.height * view.scaleY,
    );
    this.picture = allOver(this.photoId, stroke, long);
  }

  private begin(view: PaintedView, stroke: Stroke): PaintedStroke {
    this.view = view;
    const placed = viewOf(view, this.frame);
    const short = Math.min(placed.photo.width, placed.photo.height);
    const made: PaintedStroke = renderEngine.brush.begin(placed, {
      widest: Math.max(1, (stroke.size / 100) * short * widest(stroke)),
      seed: this.seed,
      grew: () => {
        if (!this.over && made === this.painted) this.show();
      },
      ...(stroke.symmetry ? { symmetry: stroke.symmetry } : {}),
      ...(mixes(stroke)
        ? {
            mixer: {
              dirty: !!stroke.brush?.dirty,
              shown: (part) =>
                stroke.brush?.sampleAll
                  ? shownPart(this.photoId, part)
                  : wetIn(this.photoId, part),
            },
          }
        : stroke.autoMask === undefined
          ? {}
          : {
              // What the stage shows, for the first strokes.
              like: (part) =>
                beneathIn(this.photoId, part) ?? shownPart(this.photoId, part),
            }),
    });
    return made;
  }

  /** The stroke with more points to it. */
  go(stroke: Stroke) {
    this.stroke = stroke;
    const view = strokesPlaced(this.photoId);
    if (view && !this.painted) {
      this.painted = this.begin(view, stroke);
      this.look();
    } else if (view && this.view && !this.next && this.isAway(view)) {
      const next = this.begin(view, stroke);
      this.next = next;
      next.go(stroke);
      void next.whole().then(() => {
        this.painted?.end();
        this.painted = next;
        this.next = null;
        if (this.stroke) next.go(this.stroke);
        if (!this.over) this.show();
      });
      return;
    }
    this.painted?.go(stroke);
  }

  /** Whether the photo is shown larger or smaller by now, or moved past what is painted of it. */
  private isAway(view: PaintedView) {
    const { view: was } = this;
    if (!was) return false;
    return (
      view.scaleX !== was.scaleX ||
      Math.abs(view.left - was.left) > was.width * PAST ||
      Math.abs(view.top - was.top) > was.height * PAST
    );
  }

  /** What it shows by now; null while nothing is painted. */
  shown(): StrokeOnScreen | null {
    const { painted, stroke, picture, selected, inside, onto } = this;
    if (!painted || !stroke) return null;
    const { canvas, box } = painted;
    const changed = () => painted.takeChanged();
    return {
      stroke,
      cover: { canvas, box },
      ...(onto?.now
        ? { within: onto.now }
        : selected && inside
          ? { within: inside.cover }
          : {}),
      // Where it goes alone, until what it is to show is drawn.
      look:
        (selected && !inside) ||
        (onto && !onto.now) ||
        (stroke.erase && !picture)
          ? { kind: 'tint' }
          : picture
            ? { kind: 'picture', picture, changed }
            : { kind: 'paint', changed },
    };
  }

  private show() {
    paintLive(this.photoId, this.shown());
  }

  /** The hand let go; what it painted, cut out, once all of it is painted. Null when none of it is seen. */
  async end(): Promise<StrokeOnScreen['cover'] | null> {
    this.over = true;
    this.unhear();
    const painted = this.next ?? this.painted;
    if (this.stroke) painted?.go(this.stroke);
    await painted?.whole();
    if (this.painted !== painted) this.painted?.end();
    return painted?.end() ?? null;
  }

  /** Called off. */
  drop() {
    this.over = true;
    this.unhear();
    this.painted?.end();
    this.next?.end();
  }
}
