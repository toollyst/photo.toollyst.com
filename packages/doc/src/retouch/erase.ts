import {
  type AreaShape,
  type FormValues,
  MOST_PARTS,
  nearGroups,
  normalizeAreaShape,
  type PixelBox,
  type Size,
  type Stroke,
  sameData,
  textureLooks,
} from '@photo/engine';

import type { EraseBy, FillBy } from '../area/area-work';
import {
  type Hole,
  type HoleMask,
  holesFrom,
  holesOf,
  holeValues,
  type Piece,
  piecesTouch,
  splitHoles,
  stepHoles,
  strokePiece,
  unionBox,
} from '../area/holes';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { isStepOn, stepIndex } from '../read';
import { stepLayers } from '../step-layers';
import { isHandStep, isRetouchStep, NEW_FILL } from './retouch';
import {
  anyMeet,
  boxesMeet,
  looksFrom,
  type Marks,
  marksOf,
} from './retouch-marks';
import { editTo, laidAt, paintedLayers, withLayer } from './retouch-paint';
import {
  goesOn,
  laidOver,
  type Place,
  placeFor,
  type RetouchOn,
  type Seen,
  sampleAt,
  strokesPlace,
  takesMore,
} from './retouch-place';

/*
 * What is painted over taken away and filled from round it, as edits of
 * fill layers whose masks are the holes (`holes.ts`).
 *
 * The model fills each hole from a square round it, those first in the
 * picture first, so two holes that are in each other's squares are on
 * layers of their own, the one that is read under the one that reads it:
 * then a hole added never changes, or has filled again, one that is done.
 * What is painted on past a hole's edge makes it wider and it is filled
 * anew; wider, it may read another: then it goes, whole, on a layer over
 * that. Painted all inside a hole, it is a hole of its own over it: what
 * was filled there wasn't right.
 */

/** Past this many holes a layer takes no more: past `MOST_PARTS` the engine fills them all as one. */
const MOST_HOLES = MOST_PARTS - 4;

export type Erasing = {
  /** What was painted, each as it is kept (`withStrokeMargin`), in order. */
  strokes: readonly Stroke[];
  on: RetouchOn;
  fill: EraseBy;
  /** The selection it is kept inside of. */
  within?: AreaShape | null;
  /**
   * Holes a stroke is all inside of (`holeKey`), by the stroke's place: it
   * is filled again over them. Told by the window, which draws them.
   */
  inside?: ReadonlyMap<number, ReadonlySet<string>>;
};

/** A hole by its layer and its first thing, so it is the same one once others changed. */
export const holeKey = (stepId: string, hole: Hole): string =>
  `${stepId} ${hole.pieces[0]?.stroke}`;

type At = { step: Step; hole: Hole };

/** The layers erasing goes on on, or makes a hole of wider: at the place it is aimed or over it, made the same way. */
function eligible(
  photo: PhotoDocument,
  { on, fill, within = null }: Erasing,
): Step[] {
  const { start, groupId } = strokesPlace(photo, on);
  return photo.steps.filter((step, index) => {
    if (index < start) return false;
    if (on.on === 'layer' && step.groupId !== groupId) return false;
    return (
      takesMore(photo, step, {
        kind: 'inpaint',
        same: {
          fill,
          sample: sampleAt(photo, { index, groupId: step.groupId }),
        },
      }) && sameWithin(step, within)
    );
  });
}

const sameWithin = (step: Step, within: AreaShape | null) =>
  sameData(stepHoles(step)?.within ?? null, within ?? null);

/** Holes some strokes touch, of the layers that may be made wider, but those they are all inside of. */
export function touchedHoles(
  photo: PhotoDocument,
  erasing: Erasing,
  frame: Size,
): { stroke: number; at: At }[] {
  const holes = eligible(photo, erasing).flatMap((step) =>
    holesOf(step, frame).map((hole) => ({ step, hole })),
  );
  return erasing.strokes.flatMap((stroke, index) => {
    const piece = strokePiece(stroke, index, frame);
    return holes
      .filter(({ hole }) => onHole(piece, hole))
      .map((at) => ({ stroke: index, at }));
  });
}

const onHole = (piece: Piece, hole: Hole) =>
  boxesMeet(piece.box, hole.box) &&
  hole.pieces.some((each) => piecesTouch(each, piece));

/** What a hole paints and reads. */
function holeMarks(box: PixelBox, fill: EraseBy, frame: Size): Marks {
  return {
    painted: [box],
    reads: [fill === 'model' ? looksFrom(box, frame) : textureLooks(box, 2)],
  };
}

/** Whether one of two holes on one layer would be filled from where the other is. */
const readEachOther = (a: PixelBox, b: PixelBox, frame: Size) =>
  boxesMeet(looksFrom(a, frame), b) || boxesMeet(looksFrom(b, frame), a);

/** A hole to put on a layer: its strokes (and what was there before them). */
type Loose = { mask: HoleMask; box: PixelBox };

const looseOf = (mask: HoleMask, boxes: readonly PixelBox[]): Loose => ({
  mask,
  box: unionBox(boxes),
});

const holeStep = (step: Step, mask: HoleMask): Step => ({
  ...step,
  values: { ...step.values, ...holeValues(mask) },
});

const replaced = (photo: PhotoDocument, next: Step): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((step) => (step.id === next.id ? next : step)),
});

const joined = (a: HoleMask, b: HoleMask): HoleMask => ({
  base: [...a.base, ...b.base],
  strokes: [...a.strokes, ...b.strokes],
  within: a.within,
});

/** Works the edit out on a copy of the document, one hole after another. */
class Eraser {
  /** The layers anything was put on, or taken from. */
  readonly changed = new Set<string>();

  constructor(
    public photo: PhotoDocument,
    private readonly erasing: Erasing,
    private readonly seen: Seen,
    private readonly others: string[],
  ) {}

  private get frame() {
    return this.seen.frame;
  }

  private get within(): AreaShape | null {
    return this.erasing.within ?? null;
  }

  private put(photo: PhotoDocument, id: string) {
    this.photo = photo;
    this.changed.add(id);
    return id;
  }

  /** A hole on a layer of its own at `place`. */
  private lay(loose: Loose, place: Place): string | null {
    const values: FormValues = {
      ...NEW_FILL,
      fill: this.erasing.fill,
      sample: sampleAt(this.photo, place),
      ...holeValues(loose.mask),
    };
    const made = laidAt(
      this.photo,
      place,
      { toolId: 'layer:inpaint', values },
      this.others,
    );
    return made && this.put(made.photo, made.id);
  }

  /** Whether a layer takes a hole more without any on it being filled from, or changed by, another. */
  private fits(step: Step, box: PixelBox): boolean {
    const holes = holesOf(step, this.frame);
    return (
      this.erasing.fill === 'model' &&
      holes.length < MOST_HOLES &&
      holes.every((hole) => !readEachOther(box, hole.box, this.frame))
    );
  }

  /** A hole of its own, apart from any other: on the layer gone on with, or on a new one over it. */
  add(loose: Loose) {
    const { fill, on } = this.erasing;
    const place = placeFor(
      this.photo,
      on,
      holeMarks(loose.box, fill, this.frame),
      this.seen,
    );
    const under = goesOn(this.photo, place, {
      kind: 'inpaint',
      same: { fill, sample: sampleAt(this.photo, place) },
    });
    if (
      under &&
      sameWithin(under, this.within) &&
      this.fits(under, loose.box)
    ) {
      const mask = stepHoles(under);
      if (mask) {
        this.put(
          replaced(this.photo, holeStep(under, joined(mask, loose.mask))),
          under.id,
        );
        return;
      }
    }
    this.lay(loose, place);
  }

  /**
   * Holes made wider by `strokes`, and put together when they are more
   * than one: where they are, or on a layer over what they read now.
   * False when neither can be without taking away what was done over them.
   */
  widen(holes: readonly At[], strokes: readonly Stroke[]): boolean {
    const { frame, photo } = this;
    const { fill } = this.erasing;
    const more = strokes.map((stroke, i) => strokePiece(stroke, i, frame));
    const box = unionBox([
      ...holes.map(({ hole }) => hole.box),
      ...more.map((piece) => piece.box),
    ]);
    const layers = [...new Set(holes.map(({ step }) => step))].sort(
      (a, b) => stepIndex(photo, a.id) - stepIndex(photo, b.id),
    );
    const low = stepIndex(photo, layers[0].id);
    const marks = holeMarks(box, fill, frame);

    // The topmost layer it has to be over: what it reads that was filled,
    // and what was painted on its place with other tools.
    let floor = stepIndex(photo, layers[layers.length - 1].id);
    photo.steps.forEach((step, index) => {
      if (index <= floor || !isHandStep(step)) return;
      if (!isStepOn(photo, step) || !this.near(step, layers[0])) return;
      const over = marksOf(step, frame);
      if (!over) return;
      const under =
        step.toolId === 'layer:inpaint'
          ? anyMeet(marks.reads, over.painted)
          : anyMeet(
              more.map((piece) => piece.box),
              over.painted,
            ) ||
            anyMeet(
              holes.map(({ hole }) => hole.box),
              over.painted,
            );
      if (under && !this.hides(low, index, marks)) floor = index;
    });

    const [only] = layers;
    const alone = layers.length === 1 && stepIndex(photo, only.id) === floor;
    const own = new Set(
      holes.flatMap(({ hole }) => hole.pieces.map(({ stroke }) => stroke)),
    );
    const beside = holesOf(only, frame).filter(
      (hole) => !hole.pieces.some(({ stroke }) => own.has(stroke)),
    );
    if (
      alone &&
      (fill === 'texture' ||
        beside.every((hole) => !readEachOther(box, hole.box, frame)))
    ) {
      const mask = stepHoles(only);
      if (!mask) return false;
      const strokesNow = [...mask.strokes, ...strokes];
      this.put(
        replaced(photo, holeStep(only, { ...mask, strokes: strokesNow })),
        only.id,
      );
      return true;
    }
    return this.move(holes, strokes, { box, low, floor });
  }

  /** Whether a layer is where another is, not on a picture laid there. */
  private near(step: Step, other: Step): boolean {
    return (
      step.groupId === other.groupId ||
      sampleAt(this.photo, { index: 0, groupId: step.groupId }) === 'all'
    );
  }

  /** Whether going from `from` over step `index` would hide something laid on the photo there. */
  private hides(from: number, index: number, { painted }: Marks): boolean {
    const step = this.photo.steps[index];
    return laidOver(this.photo, [from, index], painted, this.seen).some(
      (at) => !step.groupId || this.photo.steps[at]?.groupId !== step.groupId,
    );
  }

  /** The holes, with `strokes`, taken off their layers and put right over step `floor`, and the holes between that read them after them. */
  private move(
    holes: readonly At[],
    strokes: readonly Stroke[],
    { box, low, floor }: { box: PixelBox; low: number; floor: number },
  ): boolean {
    const { frame, photo } = this;
    const between = photo.steps
      .slice(low, floor + 1)
      .filter((step) => isRetouchStep(step));
    const gone: At[] = [...holes];
    const isGone = (step: Step, hole: Hole) =>
      gone.some((at) => at.step === step && at.hole === hole);
    // What was filled from where they were is filled again after them.
    for (let more = this.erasing.fill === 'model'; more; ) {
      more = false;
      for (const step of between) {
        if (step.toolId !== 'layer:inpaint') continue;
        for (const hole of holesOf(step, frame)) {
          const reads = looksFrom(hole.box, frame);
          if (
            !isGone(step, hole) &&
            stepIndex(photo, step.id) >
              Math.min(...gone.map((at) => stepIndex(photo, at.step.id))) &&
            gone.some((at) => at.step !== step && boxesMeet(reads, at.hole.box))
          ) {
            gone.push({ step, hole });
            more = true;
          }
        }
      }
    }
    const neighbors = gone.slice(holes.length);
    // What other tools copied from there, or painted on a neighbor, would
    // show what was taken away again, or be covered.
    const kept = between.some((step) => {
      if (step.toolId === 'layer:inpaint') return false;
      const over = marksOf(step, frame);
      return (
        !!over &&
        (anyMeet(
          over.reads,
          gone.map(({ hole }) => hole.box),
        ) ||
          anyMeet(
            over.painted,
            neighbors.map(({ hole }) => hole.box),
          ))
      );
    });
    if (kept) return false;

    // Each layer without its holes that go; one that has no other left goes.
    const left = new Map<Step, Step | null>();
    for (const layer of new Set(gone.map(({ step }) => step))) {
      const mask = stepHoles(layer);
      if (!mask) return false;
      const { rest } = splitHoles(mask, goneFrom(gone, layer), frame);
      left.set(layer, rest && holeStep(layer, rest));
    }
    const wider = takenFrom(holes, frame);
    if (!wider) return false;
    // A layer all of whose holes go is the one they go on: its name is kept.
    const itself = holes.find(({ step }) => left.get(step) === null)?.step;
    const { groupId } = photo.steps[floor];
    const mask = {
      ...wider,
      strokes: [...wider.strokes, ...strokes],
      within: this.within,
    };
    const rest = (steps: readonly Step[]) =>
      steps.flatMap((step) => {
        const now = left.get(step);
        return now === null ? [] : [now ?? step];
      });
    const under = rest(photo.steps.slice(0, floor + 1));
    this.photo = {
      ...photo,
      steps: [
        ...under,
        ...(itself ? [holeStep(itself, mask)] : []),
        ...rest(photo.steps.slice(floor + 1)),
      ],
    };
    for (const layer of left.keys()) this.changed.add(layer.id);
    const id =
      itself?.id ??
      this.lay(looseOf(mask, [box]), {
        index: under.length,
        ...(groupId ? { groupId } : {}),
      });
    if (id) this.after(neighbors, { id, box });
    return true;
  }

  /** The holes that read a moved one, over it: with it where the engine fills them together, else each on a layer over the last. */
  private after(
    neighbors: readonly At[],
    moved: { id: string; box: PixelBox },
  ) {
    const { frame } = this;
    let last = moved;
    for (const at of neighbors) {
      const mask = takenFrom([at], frame);
      const layer = this.photo.steps.find(({ id }) => id === last.id);
      const with_ = layer && stepHoles(layer);
      if (!mask || !layer || !with_) continue;
      const { box } = at.hole;
      if (nearGroups([last.box, box])[0] === nearGroups([last.box, box])[1]) {
        this.photo = replaced(this.photo, holeStep(layer, joined(with_, mask)));
        last = { id: last.id, box: unionBox([last.box, box]) };
        continue;
      }
      const id = this.lay(looseOf(mask, [box]), {
        index: stepIndex(this.photo, last.id) + 1,
        ...(layer.groupId ? { groupId: layer.groupId } : {}),
      });
      if (id) last = { id, box };
    }
  }
}

const goneFrom = (all: readonly At[], layer: Step) =>
  all.filter(({ step }) => step === layer).map(({ hole }) => hole);

/** Some holes, of whatever layers, as one mask of their own. */
function takenFrom(holes: readonly At[], frame: Size): HoleMask | null {
  const masks = [...new Set(holes.map(({ step }) => step))].flatMap((layer) => {
    const mask = stepHoles(layer);
    return mask ? [splitHoles(mask, goneFrom(holes, layer), frame).taken] : [];
  });
  return masks.length ? masks.reduce(joined) : null;
}

/** Things joined by what they touch, by index. */
function groupsOf(
  count: number,
  pairs: readonly (readonly [number, number])[],
) {
  const root = Array.from({ length: count }, (_, i) => i);
  const of = (i: number): number => (root[i] === i ? i : of(root[i]));
  for (const [a, b] of pairs) root[of(b)] = of(a);
  return (i: number) => of(i);
}

/**
 * Takes away what `strokes` are over, filled from round it. Holes they
 * touch are made wider; else each is a hole of its own. The result is the
 * layers that changed. Null when it can't be there, or nothing changes.
 */
export function eraseStrokes(
  photo: PhotoDocument,
  { within, ...rest }: Erasing,
  seen: Seen,
  others: string[],
): Edit<string[]> | null {
  const erasing: Erasing = {
    ...rest,
    within: within ? normalizeAreaShape(within) : null,
  };
  const { strokes, on, inside } = erasing;
  if (on.held || !strokes.length) return null;
  const { frame } = seen;
  const eraser = new Eraser(withLayer(photo, on), erasing, seen, others);

  const touched = touchedHoles(eraser.photo, erasing, frame).filter(
    ({ stroke, at }) => !inside?.get(stroke)?.has(holeKey(at.step.id, at.hole)),
  );
  const holes = [...new Set(touched.map(({ at }) => at.hole))];
  const count = strokes.length;
  const pieces = strokes.map((stroke, i) => strokePiece(stroke, i, frame));
  const root = groupsOf(count + holes.length, [
    ...touched.map(
      ({ stroke, at }) => [stroke, count + holes.indexOf(at.hole)] as const,
    ),
    ...pieces.flatMap((a, i) =>
      pieces
        .slice(0, i)
        .flatMap((b, j) => (piecesTouch(a, b) ? [[j, i] as const] : [])),
    ),
  ]);

  const apart: number[] = [];
  const wider = new Map<number, number[]>();
  strokes.forEach((_, i) => {
    const on = holes.some((_, h) => root(count + h) === root(i));
    if (on) wider.set(root(i), [...(wider.get(root(i)) ?? []), i]);
    else apart.push(i);
  });
  for (const indexes of wider.values()) {
    const mine = indexes.map((i) => strokes[i]);
    // The document may have changed since: found again on it as it is now.
    const now = touchedHoles(eraser.photo, { ...erasing, strokes: mine }, frame)
      .filter(
        ({ stroke, at }) =>
          !inside?.get(indexes[stroke])?.has(holeKey(at.step.id, at.hole)),
      )
      .map(({ at }) => at);
    const at = now.filter(
      ({ hole }, i) => now.findIndex((each) => each.hole === hole) === i,
    );
    if (!at.length || !eraser.widen(at, mine)) apart.push(...indexes);
  }

  // Those that come at once: what the engine fills as one stays one; of
  // two where one reads the other, the one read goes under.
  const { fill } = erasing;
  const loose = (
    fill === 'model'
      ? holesFrom(apart.map((i) => pieces[i]))
      : apart.length
        ? [
            {
              pieces: apart.map((i) => pieces[i]),
              box: unionBox(apart.map((i) => pieces[i].box)),
            },
          ]
        : []
  ).map(({ pieces: own, box }) => ({
    box,
    mask: {
      base: [],
      within: erasing.within ?? null,
      strokes: own
        .map(({ stroke }) => Number(stroke))
        .sort((a, b) => a - b)
        .map((i) => strokes[i]),
    },
  }));
  for (const each of readFirst(loose, frame)) eraser.add(each);
  return eraser.changed.size
    ? editTo(photo, eraser.photo, {
        label: 'Erase',
        result: [...eraser.changed],
      })
    : null;
}

/** Holes in an order where each comes after those it reads; ones that read each other, as they were painted. */
function readFirst(holes: readonly Loose[], frame: Size): Loose[] {
  const left = [...holes];
  const out: Loose[] = [];
  const reads = (a: Loose, b: Loose) =>
    boxesMeet(looksFrom(a.box, frame), b.box);
  while (left.length) {
    const next =
      left.find((one) =>
        left.every(
          (other) => other === one || !reads(one, other) || reads(other, one),
        ),
      ) ?? left[0];
    left.splice(left.indexOf(next), 1);
    out.push(next);
  }
  return out;
}

/**
 * What was erased taken back where `stroke` goes, on every fill it is on
 * where the tool is aimed: exactly there, no margin. `bare`: the layers no
 * hole is left on then, which go. Null when nothing is erased there.
 */
export function takeBackErased(
  photo: PhotoDocument,
  {
    stroke,
    on,
    kind = 'inpaint',
    bare = [],
  }: {
    stroke: Pick<Stroke, 'size' | 'points' | 'pressure'>;
    on: RetouchOn;
    kind?: 'inpaint' | 'patch';
    bare?: readonly string[];
  },
  frame: Size,
): Edit<string[]> | null {
  const back: Stroke = {
    erase: true,
    size: stroke.size,
    points: stroke.points,
    ...(stroke.pressure ? { pressure: stroke.pressure } : {}),
  };
  const piece = strokePiece(back, 0, frame);
  const touched = paintedLayers(photo, kind, on).filter((step) =>
    holesOf(step, frame).some(
      ({ box, pieces }) =>
        boxesMeet(box, piece.box) &&
        pieces.some((each) => piecesTouch(each, piece)),
    ),
  );
  if (!touched.length) return null;
  const steps = photo.steps.flatMap((step) => {
    if (!touched.includes(step)) return [step];
    const mask = stepHoles(step);
    if (!mask || bare.includes(step.id)) return [];
    return [holeStep(step, { ...mask, strokes: [...mask.strokes, back] })];
  });
  return editTo(
    photo,
    { ...photo, steps },
    {
      label: 'Take back retouching',
      result: touched.map(({ id }) => id),
    },
  );
}

/** How the holes of a layer are filled. */
export const fillOf = (step: Step): FillBy =>
  (stepLayers(step)?.[0]?.props.fill as FillBy | undefined) ?? 'texture';
