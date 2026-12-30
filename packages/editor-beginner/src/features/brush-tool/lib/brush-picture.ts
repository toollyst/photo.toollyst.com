import { brushOnPhoto } from '@photo/doc';
import {
  type Brush,
  hashString,
  renderEngine,
  type Size,
  type Stroke,
  stableStringify,
} from '@photo/engine';
import { useEffect, useState } from 'react';

import { tipsOf } from '../model/brush';

/*
 * What a brush paints, for its tile: a stroke that rises and falls, pressed
 * lightly at its ends, by the very dabs a hand's would have.
 */

const POINTS = 40;
/** How wide it is there, of the tile's height: a wide brush's marks are seen, a thin one's line. */
const WIDE = { line: 0.24, marks: 0.46 };

/** A stroke of a brush across a picture so large. */
export function strokeForPicture(
  brush: Brush,
  { width, height }: Size,
): Stroke {
  const { mixer: _mixer, blend: _blend, ...own } = brush;
  const marks = !!own.tip && (own.spacing ?? 25) >= 14;
  const share = marks ? WIDE.marks : WIDE.line;
  // Room for what strays from its line.
  const strays = Math.min(0.3, (share * (own.scatter ?? 0)) / 100);
  const inset = share / 2 + strays;
  const beside = Math.max(0.05, (inset * height) / width);
  const points: number[] = [];
  const pressure: number[] = [];
  for (let i = 0; i <= POINTS; i++) {
    const along = i / POINTS;
    const wave = Math.sin(along * Math.PI * 2);
    points.push(
      beside + (1 - 2 * beside) * along,
      0.5 + Math.max(0, 0.47 - inset) * 0.85 * wave,
    );
    pressure.push(Math.min(1, 0.2 + 1.1 * Math.sin(along * Math.PI)));
  }
  const short = Math.min(width, height);
  return {
    erase: false,
    size: 100 * share,
    points,
    pressure,
    color: '#000000',
    brush: {
      ...brushOnPhoto(own, short),
      // As coarse as it is beside a brush so wide on a photo.
      ...(own.texture
        ? { textureScale: Math.max(3, (own.textureScale ?? 2) * 4) }
        : {}),
      colorJitter: 0,
      hueJitter: 0,
      brightnessJitter: 0,
    },
  };
}

const pictures = new Map<string, Promise<ImageBitmap | null>>();
/** No more than so many are kept. */
const MOST = 400;

type Files = Readonly<Record<string, Blob>>;

/** A brush's picture, black on clear, made once. */
export function brushPicture(
  brush: Brush,
  files: Files,
  size: Size,
): Promise<ImageBitmap | null> {
  const stroke = strokeForPicture(brush, size);
  const key = hashString(stableStringify([stroke, size]));
  const known = pictures.get(key);
  if (known) return known;
  const made = tipsOf(brush, files).then((tips) =>
    renderEngine.brushPictures.draw(stroke, size, tips),
  );
  pictures.set(key, made);
  made.catch(() => pictures.delete(key));
  if (pictures.size > MOST) pictures.delete([...pictures.keys()][0]);
  return made;
}

/** The same while rendering: the one before until it is there. `load` brings the brush, which may be on the disk. */
export function useBrushPicture(
  load: () => Promise<{ brush: Brush; files: Files } | null>,
  /** What it is of: another is asked for once this is another. */
  of: string,
  { width, height }: Size,
  on = true,
): ImageBitmap | null {
  const [picture, setPicture] = useState<ImageBitmap | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: `of` says what `load` brings
  useEffect(() => {
    if (!on || !width) return;
    let gone = false;
    void load()
      .then((whole) =>
        whole
          ? brushPicture(whole.brush, whole.files, { width, height })
          : null,
      )
      .then(
        (made) => {
          if (!gone) setPicture(made);
        },
        (error) => console.warn(error),
      );
    return () => {
      gone = true;
    };
  }, [of, on, width, height]);
  return picture;
}
