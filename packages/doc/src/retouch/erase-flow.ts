import type { Area, AreaShape, FormValues, Stroke } from '@photo/engine';

import { areaJob } from '../area/area';
import type { EraseBy } from '../area/area-work';
import type { FillMargin } from '../area/fill-margin';
import { holesOf, holeValues, splitHoles, stepHoles } from '../area/holes';
import { brushMargin, withStrokeMargin } from '../area/stroke-margin';
import type { PictureAspect } from '../canvas/layout';
import type { PhotoDocument, Step } from '../document';
import type { Edit } from '../edit';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { stepLayers } from '../step-layers';
import {
  type Erasing,
  eraseStrokes,
  holeKey,
  takeBackErased,
  touchedHoles,
} from './erase';
import { isRetouchStep } from './retouch';
import {
  dropStroke,
  keptWithin,
  type PaintedOn,
  paintedArea,
  strokesOf,
  takeBackPainted,
  withLayer,
} from './retouch-paint';
import type { RetouchOn } from './retouch-place';

/*
 * Erasing with a brush where the window has to look first: how much of a
 * stroke is inside a hole that is there, whether more than half the picture
 * would be filled, whether anything is left of a layer that was taken back
 * from.
 */

type Ports = Pick<PhotoPorts, 'frame' | 'areaShare'>;

/** At most this much of a picture is filled from the rest of it, as the layer has it (`inpaint`). */
const MOST = 0.5;
/** A stroke this much inside a hole fills it again: it isn't made wider. */
const INSIDE = 0.9;

export type EraseStrokes = {
  /** What was painted: the way, and how wide the brush was. */
  strokes: readonly Pick<Stroke, 'size' | 'points' | 'pressure'>[];
  margin: FillMargin;
  on: RetouchOn;
  fill: EraseBy;
  within?: Area | null;
  /** Whether a hole (`holeKey`) hasn't been seen filled yet: painted inside, it is the same one still. */
  unseen?: (key: string) => boolean;
  pictureAspect?: PictureAspect;
};

const whole = (area: Area): AreaShape => ({ kind: 'area', area });

/** What of the document the place of a stroke is told by. */
const retouched = (photo: PhotoDocument) => photo.steps.filter(isRetouchStep);

/** The area a fill's mask says. */
const areaIn = (values: FormValues) => values.maskSelection as Area;

/** Takes away what `strokes` are over, filled from round it (`eraseStrokes`), as one edit. `too-wide` when more than half the picture would be filled at once. */
export async function eraseStrokesFlow(
  photo: PhotoDocument,
  how: EraseStrokes,
  ports: Ports,
): Promise<Flow<string[]>> {
  const { frame } = ports;
  const { on, fill, within, unseen, pictureAspect } = how;
  if (!how.strokes.length || on.held) return { problem: 'nothing' };
  const erasing: Erasing = {
    strokes: how.strokes.map((stroke) =>
      withStrokeMargin(
        stroke,
        how.margin === 'brush' ? brushMargin(stroke.size) : how.margin,
      ),
    ),
    on,
    fill,
    within: within ? whole(within) : null,
  };
  const share = async (area: Area) => {
    const job = areaJob(photo, area);
    return job ? await ports.areaShare(job) : 0;
  };

  const inside = new Map<number, Set<string>>();
  const from = withLayer(photo, on);
  const own = new Map<number, number>();
  for (const { stroke: index, at } of touchedHoles(from, erasing, frame)) {
    const key = holeKey(at.step.id, at.hole);
    if (unseen?.(key)) continue;
    const { size, points, pressure } = how.strokes[index];
    const plain = paintedArea([
      { erase: false, size, points, ...(pressure ? { pressure } : {}) },
    ]);
    const mask = stepHoles(at.step);
    if (!mask) continue;
    const { taken } = splitHoles(mask, [at.hole], frame);
    const all = own.get(index) ?? (await share(plain));
    own.set(index, all);
    const shared = await share({
      ...plain,
      parts: [
        ...plain.parts,
        { op: 'intersect', shape: whole(areaIn(holeValues(taken))) },
      ],
    });
    if (all > 0 && shared / all >= INSIDE) {
      inside.set(index, (inside.get(index) ?? new Set()).add(key));
    }
  }

  const make = (now: PhotoDocument, others: string[]) =>
    eraseStrokes(now, { ...erasing, inside }, { frame, pictureAspect }, others);
  const made = make(photo, []);
  if (!made) return { problem: 'nothing' };
  for (const id of made.result) {
    const step = made.steps.find((each) => each.id === id);
    const mask = step && stepHoles(step);
    if (!step || !mask) continue;
    const boxes = holesOf(step, frame).reduce(
      (sum, { box }) => sum + box.width * box.height,
      0,
    );
    if (boxes <= MOST * frame.width * frame.height) continue;
    if ((await share(areaIn(holeValues(mask)))) > MOST) {
      return { problem: 'too-wide', assets: [] };
    }
  }
  return guarded(photo, { also: retouched }, make);
}

/**
 * A stroke that is painted erased instead: what it was over goes, and is
 * filled from round it. One edit, as if it had been erased at once.
 */
export async function eraseInsteadFlow(
  photo: PhotoDocument,
  at: PaintedOn,
  how: Omit<EraseStrokes, 'strokes' | 'on' | 'within'> & {
    /** What the eraser is on, told of the photo without the stroke. */
    on: (photo: PhotoDocument) => RetouchOn;
  },
  ports: Ports,
): Promise<Flow<string[]>> {
  const step = photo.steps.find(({ id }) => id === at.stepId);
  const stroke = step && strokesOf(step)[at.index];
  const without = (now: PhotoDocument): PhotoDocument | null => {
    const dropped = dropStroke(now, at);
    return dropped && { ...now, ...pictureOf(dropped, now) };
  };
  const bare = without(photo);
  if (!step || !stroke || stroke.erase || !bare) return { problem: 'nothing' };
  const { size, points, pressure } = stroke;
  const flow = await eraseStrokesFlow(
    bare,
    {
      ...how,
      strokes: [{ size, points, ...(pressure ? { pressure } : {}) }],
      on: how.on(bare),
      within: keptWithin(step),
    },
    ports,
  );
  if ('problem' in flow) return flow;
  return guarded(photo, { also: retouched }, (now, others) => {
    const next = without(now);
    const edit = next && flow.make(next, others);
    return edit && { ...edit, ...pictureOf(edit, next) };
  });
}

/** What of the document an edit leaves. */
const pictureOf = (edit: Edit<unknown>, now: PhotoDocument) => ({
  steps: edit.steps,
  groups: edit.groups ?? now.groups,
});

/** What a tool painted, or erased, taken back where `stroke` goes; a layer nothing is left on goes with it. `nothing` when there is none of it there. */
export async function takeBackFlow(
  photo: PhotoDocument,
  {
    kind,
    stroke,
    on,
  }: {
    kind: 'heal' | 'clone' | 'dodge' | 'rub' | 'inpaint' | 'patch';
    stroke: Pick<Stroke, 'size' | 'points' | 'soft' | 'pressure'>;
    on: RetouchOn;
  },
  ports: Ports,
): Promise<Flow<string[]>> {
  const { frame } = ports;
  const take = (
    now: PhotoDocument,
    bare: readonly string[],
  ): Edit<string[]> | null =>
    kind === 'inpaint' || kind === 'patch'
      ? takeBackErased(now, { stroke, on, kind, bare }, frame)
      : takeBackPainted(
          now,
          { kind, stroke: { ...stroke, erase: true }, on, bare },
          frame,
        );
  const made = take(photo, []);
  if (!made) return { problem: 'nothing' };
  const bare: string[] = [];
  for (const id of made.result) {
    const step = made.steps.find((each) => each.id === id);
    const area = step && leftOf(step);
    const job = area && areaJob(photo, area);
    if (job && !(await ports.areaShare(job))) bare.push(id);
  }
  return guarded(photo, { also: retouched }, (now) => take(now, bare));
}

/** What a retouching layer covers still, as an area. */
function leftOf(step: Step): Area | null {
  if (step.toolId === 'layer:inpaint' || step.toolId === 'layer:patch') {
    const mask = stepHoles(step);
    return mask && areaIn(holeValues(mask));
  }
  const strokes = stepLayers(step)?.[0]?.props.strokes as Stroke[] | undefined;
  return strokes ? paintedArea(strokes) : null;
}
