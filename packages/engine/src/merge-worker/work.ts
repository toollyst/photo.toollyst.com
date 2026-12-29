import type { Box } from '../core/spill-plane';
import { lineUp } from '../stack/align';
import { boundaryWarp, cropToFilled } from '../stack/boundary-warp';
import { fillEdges } from '../stack/fill-edges';
import { FusionStrip } from '../stack/fusion';
import { ghostShares } from '../stack/ghosts';
import { readShots } from '../stack/kind';
import { stackRows } from '../stack/merge';
import {
  gridOf,
  type PanoramaPlan,
  planPanorama,
  type StitchLayout,
  stitchLayout,
  stitchRows,
  stitchSeams,
} from '../stack/panorama';
import { seenPast } from '../stack/spilled';
import type { MergeWork, StitchedPart } from './protocol';

/*
 * A merge worker's answers: each question's piece of a merge, by the same
 * pure functions whichever thread runs them.
 */

/** A strip's floats as opaque RGBA bytes. */
function bytesOf(floats: Float32Array): Uint8ClampedArray {
  const out = new Uint8ClampedArray((floats.length / 3) * 4);
  for (let p = 0, at = 0; at < out.length; p += 3, at += 4) {
    out[at] = floats[p] * 255;
    out[at + 1] = floats[p + 1] * 255;
    out[at + 2] = floats[p + 2] * 255;
    out[at + 3] = 255;
  }
  return out;
}

/** Answers questions, holding what a merge's next ones go by. */
export function mergeWork() {
  const strips = new Map<number, FusionStrip>();
  const layouts = new Map<number, StitchLayout>();
  const stripOf = (job: number) => {
    const strip = strips.get(job);
    if (!strip) throw new Error('This merge was let go of.');
    return strip;
  };
  const layoutOf = (job: number, scale: number, plan?: PanoramaPlan) => {
    if (plan) layouts.set(job, stitchLayout(plan, scale));
    const layout = layouts.get(job);
    if (!layout) throw new Error('This merge was let go of.');
    return layout;
  };
  return (work: MergeWork): unknown => {
    switch (work.type) {
      case 'judge':
        return readShots(work.shots);
      case 'line-up':
        return lineUp(
          work.grays,
          work.reference,
          work.width,
          work.height,
          work.by,
        );
      case 'ghosts':
        return ghostShares(
          work.shots,
          work.reference,
          work.width,
          work.height,
          work.amount,
        );
      case 'rows': {
        const out = new Uint8ClampedArray(work.shots[0].length);
        stackRows(work.shots, work.mode, out);
        return out;
      }
      case 'plan':
        return planPanorama(work.grays, work.layout);
      case 'grid':
        return gridOf(
          layoutOf(work.job, work.scale, work.plan),
          work.k,
          work.photo,
        );
      case 'seams': {
        const { plan, scale, reach, colors, blend, crop } = work;
        const layout = stitchLayout(plan, scale);
        return stitchSeams(layout, plan, reach, colors, { blend, crop });
      }
      case 'stitch': {
        const { job, plan, scale, shots, seams, part } = work;
        const data = new Uint8ClampedArray(part.width * part.height * 4);
        stitchRows(layoutOf(job, scale, plan), shots, seams, part, data);
        const more: (Box | null)[] | null = seenPast(shots);
        return { data, more } satisfies StitchedPart;
      }
      case 'edges': {
        const { picture, warp, after } = work;
        const out = warp ? boundaryWarp(picture, warp) : picture;
        if (after === 'fill') return fillEdges(out);
        return after === 'crop' ? cropToFilled(out) : out;
      }
      case 'strip':
        strips.set(work.job, new FusionStrip(work.fusion, work.plan));
        return null;
      case 'weigh':
        stripOf(work.job).weigh(work.shot);
        return null;
      case 'add':
        return stripOf(work.job).add(work.shot);
      case 'made':
        return bytesOf(stripOf(work.job).made(work.broad));
      case 'done':
        strips.delete(work.job);
        layouts.delete(work.job);
        return null;
    }
  };
}

/** What an answer hands over rather than copies: every buffer in it, once. */
export function buffersOf(value: unknown): ArrayBuffer[] {
  const found = new Set<ArrayBuffer>();
  const look = (each: unknown) => {
    if (ArrayBuffer.isView(each)) {
      if (each.buffer instanceof ArrayBuffer) found.add(each.buffer);
    } else if (Array.isArray(each)) {
      // A list of plain numbers holds none.
      if (typeof each[0] === 'object') for (const inner of each) look(inner);
    } else if (each && typeof each === 'object') {
      for (const inner of Object.values(each)) look(inner);
    }
  };
  look(value);
  return [...found];
}
