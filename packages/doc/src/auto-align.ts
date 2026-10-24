import {
  type AutoBlendMethod,
  alignAffine,
  autoBlendMasks,
  cornersOnImage,
  type Placement,
  SQUARE_CORNERS,
} from '@photo/engine';

import { maskValues } from './area';
import { distortStep, isBendable, pictureBox } from './distort';
import type { PhotoDocument, Step } from './document';
import type { Edit } from './edit';
import { guarded } from './flow-reads';
import type { Flow, PhotoPorts } from './flows';
import { aloneJobs } from './jobs';
import { BOARD_TOOL, isStepOn, zoneSpans } from './read';
import { sliceRender } from './slices';

/*
 * Photoshop's Edit › Auto-Align Layers and Auto-Blend Layers. Align: layers
 * of one scene (a bracket, a focus stack, a group shot) lined up on one of
 * them. Each is drawn alone
 * on gray, small, and the engine's aligner (`alignAffine`: Lucas–Kanade
 * on edges, so exposures don't matter) finds how it sits against the
 * reference; its corners then move by the inverse, as a Distort, so each
 * stays an editable box. One undo. Blend: each given a pixel mask so
 * every part shows from the layer sharpest there (a focus stack) or
 * furthest inside it (a panorama), as the engine's `autoBlendMasks` works
 * out from each drawn alone. One undo.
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

/** The pictures among `ids` (images, Pixels, layers; shown and not locked), bottom first. */
function picturesOf(photo: PhotoDocument, ids: readonly string[]): string[] {
  const order = (id: string) => {
    const step = stepFor(photo, id);
    return step ? photo.steps.indexOf(step) : -1;
  };
  return [...new Set(ids)]
    .filter((id) => {
      const step = stepFor(photo, id);
      return !!step && isStepOn(photo, step) && isBendable(photo, id);
    })
    .sort((a, b) => order(a) - order(b));
}

/**
 * What aligning or blending `layers` read, for the guard: each drawn alone,
 * and whether it shows and is locked.
 */
const picturesRead = (photo: PhotoDocument, layers: readonly string[]) => ({
  steps: layers.map((id) => stepFor(photo, id)?.id ?? id),
  also: (now: PhotoDocument) => layers.map((id) => aloneJobs(now, id)),
});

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
  const layers = picturesOf(photo, ids);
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
  return guarded(photo, picturesRead(photo, layers), (now) =>
    alignEdit(now, moves, ports.frame),
  );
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

/** The long side layers are blended at: masks spread over the whole picture. */
const BLEND_SIDE = 1536;

/**
 * Auto-Blend Layers: `ids` (images, Pixels, layers; shown and not locked)
 * each given a pixel mask in place of its own, so a focus stack (`stack`)
 * shows each part from the layer sharpest there and a panorama
 * (`panorama`) from the one it is furthest inside. The result is their
 * ids. Too few: fewer than two.
 */
export async function autoBlendFlow(
  photo: PhotoDocument,
  ids: readonly string[],
  ports: Pick<PhotoPorts, 'pixels' | 'keep'>,
  { method = 'panorama' }: { method?: AutoBlendMethod } = {},
): Promise<Flow<string[]>> {
  const layers = picturesOf(photo, ids);
  if (layers.length < 2) return { problem: 'too-few', count: layers.length };
  const drawn = [];
  for (const id of layers) {
    drawn.push(
      await ports.pixels(sliceRender(photo, { alone: id }), BLEND_SIDE),
    );
  }
  const [{ width, height }] = drawn;
  if (drawn.some((each) => each.width !== width || each.height !== height)) {
    return { problem: 'nothing' };
  }
  const masks = autoBlendMasks(drawn, method);
  const assets: string[] = [];
  for (const mask of masks) {
    const data = new Uint8ClampedArray(width * height * 4);
    for (let p = 0; p < mask.length; p++) data[p * 4 + 3] = mask[p];
    assets.push(await ports.keep({ width, height, data }));
  }
  return guarded(
    photo,
    picturesRead(photo, layers),
    (now) => {
      const masked = new Map(
        layers.map((id, i) => [stepFor(now, id)?.id ?? '', assets[i]]),
      );
      if (masked.has('')) return null;
      return {
        label: 'Auto-blend layers',
        steps: now.steps.map((step) => {
          const assetId = masked.get(step.id);
          return assetId
            ? {
                ...step,
                values: {
                  ...step.values,
                  ...maskValues({ kind: 'pixels', assetId }),
                },
              }
            : step;
        }),
        selection: now.selection,
        result: layers,
      };
    },
    assets,
  );
}
