import type { PaintedPattern } from '@photo/doc';
import { layerFrame, type Photo } from '@photo/editor';
import {
  fitSide,
  PATTERNS,
  type PatternName,
  patternTile,
  stableStringify,
} from '@photo/engine';
import { useEffect, useState } from 'react';

import type { XY } from '../../../shared/lib/stage/drag-on-stage';
import { patternRepeat } from '../../../shared/model/tools/pattern-pictures';

/** A pattern over a whole photo, and how large a repeat is there, 0–1 of it. */
export type PatternPicture = {
  canvas: OffscreenCanvas;
  tile: { width: number; height: number };
};

/** The longest side it is drawn at: the screen's, no more. */
const SIDE = 2560;

const isBuiltIn = (name: unknown): name is PatternName =>
  (PATTERNS as readonly unknown[]).includes(name);

const canvasOf = (width: number, height: number) => {
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  return { canvas, context };
};

async function drawPattern(
  photo: Photo,
  pattern: PaintedPattern,
  going: () => boolean,
): Promise<PatternPicture | null> {
  const frame = layerFrame(photo);
  const { width, height } = fitSide(frame, SIDE);
  const side =
    (Number(pattern.fillPatternSize) / 100) * Math.min(width, height);
  let repeat: OffscreenCanvas | null;
  if (isBuiltIn(pattern.fillPattern)) {
    const { data, ...size } = patternTile(
      pattern.fillPattern,
      side,
      String(pattern.fill),
      String(pattern.fillPatternBackground),
    );
    const made = canvasOf(size.width, size.height);
    const pixels = new ImageData(new Uint8ClampedArray(data), size.width);
    made.context.putImageData(pixels, 0, 0);
    repeat = made.canvas;
  } else {
    const art = String(pattern.fillPatternArt ?? '');
    repeat = art ? await patternRepeat(photo.id, art, side, going) : null;
  }
  if (!repeat) return null;
  const { canvas, context } = canvasOf(width, height);
  const paint = context.createPattern(repeat, 'repeat');
  if (!paint) return null;
  // Made longer on its longer side, it is as wide as it is said all the same.
  paint.setTransform(new DOMMatrix().scale(side / repeat.width));
  context.fillStyle = paint;
  context.fillRect(0, 0, width, height);
  return {
    canvas,
    tile: {
      width: side / width,
      height: (side * repeat.height) / repeat.width / height,
    },
  };
}

/** The pattern as strokes show it while they are painted; null until it is drawn. */
export function usePatternPicture(
  photo: Photo,
  pattern: PaintedPattern,
): PatternPicture | null {
  const [drawn, setDrawn] = useState<PatternPicture | null>(null);
  const { width, height } = layerFrame(photo);
  const art = pattern.fillPattern === 'art' ? photo.steps : null;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the pattern and how large the photo is, and the layers where one of them is the pattern
  useEffect(() => {
    let going = true;
    drawPattern(photo, pattern, () => going).then(
      (made) => going && setDrawn(made),
      () => going && setDrawn(null),
    );
    return () => {
      going = false;
    };
  }, [stableStringify(pattern), width, height, art]);
  return drawn;
}

/** Where a repeat begins that is at `at` (0–1) too, before the photo's corner. */
export const originAt = (
  at: XY,
  { width, height }: PatternPicture['tile'],
): XY => ({
  x: at.x - Math.ceil(at.x / width) * width,
  y: at.y - Math.ceil(at.y / height) * height,
});

/** The pattern with a repeat beginning at `origin`. */
export function pictureFrom(
  { canvas, tile }: PatternPicture,
  origin: XY,
): OffscreenCanvas {
  const { width, height } = canvas;
  const made = canvasOf(width, height);
  // Again so many whole repeats on, for what moving it leaves empty at the end.
  const across = Math.max(1, Math.floor(1 / tile.width)) * tile.width;
  const down = Math.max(1, Math.floor(1 / tile.height)) * tile.height;
  for (let y = origin.y; y < 1; y += down) {
    for (let x = origin.x; x < 1; x += across) {
      made.context.drawImage(
        canvas,
        0,
        0,
        Math.min(1, across) * width,
        Math.min(1, down) * height,
        x * width,
        y * height,
        Math.min(1, across) * width,
        Math.min(1, down) * height,
      );
    }
  }
  return made.canvas;
}
