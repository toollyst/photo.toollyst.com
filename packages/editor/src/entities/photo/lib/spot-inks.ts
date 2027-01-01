import { markInks } from '@photo/doc';
import { renderEngine, rgbOfHex, type SpotInks } from '@photo/engine';

import type { Photo } from '../model/types';
import { colorView } from './color-view';
import { ofPieces } from './render-steps';

/*
 * A photo with its spot colors told from the rest: each in a color nothing
 * else in it has, a level or two beside its own, run apart from the photo
 * in the engine (doc's `markInks`).
 */

/** The four inks (0–1) that stand for spot colors on the photo's press; on the usual one when it prints none. */
async function standsFor(photo: Photo, solids: readonly string[]) {
  const colors = solids.map(rgbOfHex);
  const color = photo.layout?.color;
  const inks = await renderEngine.inks(
    await colorView(color, 'colors'),
    colors,
  );
  if (!inks.includes(null)) return inks;
  return renderEngine.inks(await colorView(undefined, 'colors'), colors);
}

type Inked = { steps: Photo['steps']; spots: SpotInks };

/** The photo's inks of their own, and its steps drawn with them; null when it has none. */
async function inksOfPhoto(photo: Photo): Promise<Inked | null> {
  const marked = markInks(photo);
  if (!marked) return null;
  const stand = await standsFor(
    photo,
    marked.inks.map(({ solid }) => solid),
  );
  const { steps, marks, over } = marked;
  return {
    steps,
    spots: {
      marks,
      over,
      inks: marked.inks.map(({ name, solid, cmyk }, i) => {
        const [c, m, y, k] = cmyk ?? stand[i] ?? [0, 0, 0, 100];
        return { name, solid, cmyk: [c / 100, m / 100, y / 100, k / 100] };
      }),
    },
  };
}

let runs = 0;

/**
 * What the engine says of the photo with its inks told apart, while it has
 * it (`id` there); null when it has no ink of its own.
 */
export async function inkedPhoto<T>(
  photo: Photo,
  ask: (id: string, spots: SpotInks) => Promise<T>,
): Promise<T | null> {
  const inked = await inksOfPhoto(photo);
  if (!inked) return null;
  runs += 1;
  const said: T[] = [];
  await ofPieces(
    `inks:${runs}`,
    photo.source.blob,
    { ...photo, steps: inked.steps },
    { photoId: photo.id },
    async (id) => {
      said.push(await ask(id, inked.spots));
    },
  );
  return said[0] ?? null;
}
