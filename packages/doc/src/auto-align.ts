import {
  alignAffine,
  cornersOnImage,
  type Placement,
  SQUARE_CORNERS,
} from '@photo/engine';

import { distortStep, isBendable, pictureBox } from './distort';
import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import type { Flow, PhotoPorts } from './flows';
import { BOARD_TOOL, isStepOn, zoneSpans } from './read';
import { sliceRender } from './slices';

/*
 * Photoshop's Edit › Auto-Align Layers: layers of one scene (a bracket, a
 * focus stack, a group shot) lined up on one of them. Each is drawn alone
 * on gray, small, and the engine's aligner (`alignAffine`: Lucas–Kanade
 * on edges, so exposures don't matter) finds how it sits against the
 * reference; its corners then move by the inverse, as a Distort, so each
 * stays an editable box. One undo.
 */

/** The long side layers are compared at. */
const ALIGN_SIDE = 768;

/** The most a layer may grow or shrink to line up: past it, it is not the same scene. */
const MOST_SCALE = 2;

/** How far from 1 (or 0) a warp's terms may be and still be a move alone. */
const STILL = 1 / ALIGN_SIDE;

/** 2 × 3 map of 0–1 units: x' = a·x + c·y + e, y' = b·x + d·y + f. */
type Map2 = [number, number, number, number, number, number];

function inverse([a, b, c, d, e, f]: Map2): Map2 | null {
  const det = a * d - b * c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-9) return null;
  const ia = d / det;
  const ib = -b / det;
  const ic = -c / det;
  const id = a / det;
  return [ia, ib, ic, id, -(ia * e + ic * f), -(ib * e + id * f)];
}

/** Layer `id` alone (a step, or a layer's group id) over mid gray. */
function aloneOnGray(
  photo: PhotoDocument,
  id: string,
): Pick<PhotoDocument, 'steps' | 'groups'> {
  const drawn = sliceRender(photo, { alone: id });
  const start = zoneSpans(photo).canvas[1];
  const gray: Step = {
    id: 'align:gray',
    enabled: true,
    toolId: 'layer:fill',
    values: { color: '#808080' },
  };
  return {
    groups: drawn.groups,
    steps: [...drawn.steps.slice(0, start), gray, ...drawn.steps.slice(start)],
  };
}

/** Brightness 0–1 of RGBA bytes. */
function grayOf(data: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(data.length / 4);
  for (let p = 0; p < out.length; p++) {
    out[p] =
      (0.299 * data[p * 4] +
        0.587 * data[p * 4 + 1] +
        0.114 * data[p * 4 + 2]) /
      255;
  }
  return out;
}

/** The step a layer id stands for: itself, or a layer's own step. */
const stepFor = (photo: PhotoDocument, id: string) =>
  photo.steps.find((step) => step.id === id) ??
  photo.steps.find((step) => step.groupId === id && step.toolId === BOARD_TOOL);

/**
 * Auto-Align Layers: `ids` (images, Pixels, or layers moved as one
 * picture; shown and not locked) lined up on `reference` (one of them; the
 * bottom one when not given). Each that the aligner finds against it is
 * moved and bent onto it; the result is their ids. Too few: fewer than
 * two to align.
 */
export async function autoAlignFlow(
  photo: PhotoDocument,
  ids: readonly string[],
  ports: Pick<PhotoPorts, 'pixels' | 'frame'>,
  { reference }: { reference?: string } = {},
): Promise<Flow<string[]>> {
  const order = (id: string) => {
    const step = stepFor(photo, id);
    return step ? photo.steps.indexOf(step) : -1;
  };
  const layers = [...new Set(ids)]
    .filter((id) => {
      const step = stepFor(photo, id);
      return !!step && isStepOn(photo, step) && isBendable(photo, id);
    })
    .sort((a, b) => order(a) - order(b));
  if (layers.length < 2) return { problem: 'too-few', count: layers.length };
  const base = reference && layers.includes(reference) ? reference : layers[0];
  const drawn = await ports.pixels(aloneOnGray(photo, base), ALIGN_SIDE);
  const { width, height } = drawn;
  const fixed = grayOf(drawn.data);
  const moves = new Map<string, Map2>();
  for (const id of layers) {
    if (id === base) continue;
    const moving = await ports.pixels(aloneOnGray(photo, id), ALIGN_SIDE);
    if (moving.width !== width || moving.height !== height) continue;
    const [a, b, c, d, e, f] = alignAffine(
      fixed,
      grayOf(moving.data),
      width,
      height,
    );
    // From the reference's 0–1 units to the moving one's.
    const toMoving: Map2 = [
      a,
      (b * width) / height,
      (c * height) / width,
      d,
      e / width,
      f / height,
    ];
    // A turn or scale of under a pixel across is noise: a move alone.
    if ([a - 1, b, c, d - 1].every((n) => Math.abs(n) < STILL)) {
      toMoving[0] = 1;
      toMoving[1] = 0;
      toMoving[2] = 0;
      toMoving[3] = 1;
    }
    const scale = Math.sqrt(Math.abs(a * d - b * c));
    if (!(scale > 1 / MOST_SCALE && scale < MOST_SCALE)) continue;
    const back = inverse(toMoving);
    if (back) moves.set(id, back);
  }
  return {
    make: (now) => alignEdit(now, moves, ports.frame),
    assets: [],
  };
}

/** A step whose box's corners are its own again: the box alone. */
function unbent(step: Step): Step {
  const box = step.values.placement as Placement | undefined;
  if (!box?.corners?.every((n, i) => Math.abs(n - SQUARE_CORNERS[i]) < 1e-6)) {
    return step;
  }
  const { corners: _square, ...flat } = box;
  return { ...step, values: { ...step.values, placement: flat } };
}

/** Each layer's corners moved by its map, one edit. */
function alignEdit(
  photo: PhotoDocument,
  moves: Map<string, Map2>,
  frame: { width: number; height: number },
): Edit<string[]> | null {
  let now = photo;
  const moved: string[] = [];
  for (const [id, [a, b, c, d, e, f]] of moves) {
    const box = pictureBox(now, id);
    if (!box) continue;
    const corners = cornersOnImage(box, frame);
    const points = corners.flatMap((_, i) =>
      i % 2
        ? []
        : [
            a * corners[i] + c * corners[i + 1] + e,
            b * corners[i] + d * corners[i + 1] + f,
          ],
    );
    const edit = distortStep(now, id, points, frame);
    if (!edit) continue;
    now = { ...now, steps: edit.steps.map(unbent) };
    moved.push(id);
  }
  if (!moved.length) return null;
  return {
    label: 'Auto-align layers',
    steps: now.steps,
    selection: photo.selection,
    result: moved,
  };
}
