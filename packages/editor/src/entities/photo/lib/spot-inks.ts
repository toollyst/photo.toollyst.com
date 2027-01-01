import { markInks } from '@photo/doc';
import {
  renderEngine,
  rgbOfHex,
  type Size,
  type SpotInks,
} from '@photo/engine';

import type { Photo } from '../model/types';
import { colorView } from './color-view';
import { type AskedWith, askedWith } from './picture-with';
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
      inks: marked.inks.map(({ name, solid, cmyk, black }, i) => {
        const [c, m, y, k] = cmyk ?? stand[i] ?? [0, 0, 0, 100];
        return {
          name,
          solid,
          cmyk: [c / 100, m / 100, y / 100, k / 100],
          ...(black ? { black } : {}),
        };
      }),
    },
  };
}

/** How far its inks and what they meet go into each other, in its pixels. */
const trapOf = ({ layout }: Photo) =>
  ((layout?.color?.trap ?? 0) / 25.4) * (layout?.ppi ?? 72);

let runs = 0;

/**
 * What the engine says of the photo with its inks told apart, while it has
 * it (`id` there, `trap` in its pixels); null when it has no ink of its own.
 */
export async function inkedPhoto<T>(
  photo: Photo,
  ask: (id: string, spots: SpotInks, trap: number) => Promise<T>,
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
      said.push(await ask(id, inked.spots, trapOf(photo)));
    },
  );
  return said[0] ?? null;
}

/** A photo's plates in the engine: what it is called there, its inks, and how large they are. */
export type SpotProof = Size & { key: string; spots: SpotInks };

/**
 * The photo's plates with its inks of their own, in the engine until
 * `renderEngine.leaveProof`: at the size the screen needs, or `full`. Null
 * when it has no ink of its own. Rejects as `pictureWith` does.
 */
export async function spotProof(
  photo: Photo,
  asked: Pick<AskedWith, 'full' | 'keptOnly' | 'signal'> = {},
): Promise<SpotProof | null> {
  const inked = await inksOfPhoto(photo);
  if (!inked) return null;
  runs += 1;
  const key = `proof:${runs}`;
  const { steps, spots } = inked;
  const size = await askedWith(
    photo.id,
    { ...photo, steps },
    asked,
    (jobs, how) =>
      renderEngine.proof(key, photo.id, jobs, spots, {
        ...how,
        trap: trapOf(photo),
      }),
  );
  return { ...size, key, spots };
}

/** An ink of its own in a file: how much of it (0–255) there is, a byte a pixel. */
export type SpotPlate = SpotInks['inks'][number] & { data: Uint8Array };

/** The photo's plates for a file, scaled to `size` when given; null when it has no ink of its own. */
export async function spotPlates(
  photo: Photo,
  size?: () => Promise<Size>,
): Promise<(Size & { picture: Blob; plates: SpotPlate[] }) | null> {
  const proof = await spotProof(photo, { full: true });
  if (!proof) return null;
  const { key, spots } = proof;
  try {
    const { amounts, ...file } = await renderEngine.proofFile(
      key,
      await size?.(),
    );
    return {
      ...file,
      plates: spots.inks.map((ink, i) => ({ ...ink, data: amounts[i] })),
    };
  } finally {
    renderEngine.leaveProof(key);
  }
}
