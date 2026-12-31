import { taken } from '../../render/breath';
import { quiltOnFiles } from '../../render/files';
import type { Asker } from '../../render/models/answering';
import { answered, NOT_KEPT } from '../../render/models/answering';
import { hex, planesKept } from '../../render/models/model-pictures';
import type { Pixels } from '../../retouch/pixels';
import {
  BLOCKS,
  CELLS,
  type Drawn,
  joined,
  type Quilt,
  quiltSteps,
} from '../../retouch/quilt';
import { laidSteps } from '../../retouch/quilt-lay';

/*
 * Worker only. The photo's own texture over what the erase model drew in a
 * hole (`retouch/quilt.ts`). Which places of the photo it is made of is kept
 * beside the model's answer, with the work and in a project: a photo opened
 * again has the very same stones and leaves, and nothing is looked for.
 */

const FOUR = 4;

const isPieces = (value: unknown): value is Quilt['fine'] =>
  value instanceof Float32Array &&
  value.length % FOUR === 0 &&
  value.every((at) => at >= 0 && at < CELLS);

const QUILTS = planesKept<Quilt>({
  to: ({ coarse, fine, crisp }) => ({
    about: null,
    planes: { coarse, fine, crisp },
  }),
  from: ({ planes: { coarse, fine, crisp } }) => {
    if (
      !isPieces(coarse) ||
      !isPieces(fine) ||
      !(crisp instanceof Uint8ClampedArray) ||
      crisp.length !== BLOCKS * BLOCKS
    ) {
      throw new Error('not a quilt');
    }
    return { coarse, fine, crisp } as Quilt;
  },
});

/** Blocks a side a drawing is told alike by. */
const SEEN = 32;
/** How far apart (levels) they are on average round the hole, and any of them: its edge falls a cell off at another size. */
const ALIKE = 5;
const ANYWHERE = 40;
/** Quilts chosen last, by what they were asked for: the photo's own size takes those of its smaller copy. */
const LAST = 16;
const last = new Map<string, { seen: Float32Array; quilt: Quilt }>();

/** What a model was given and drew in broad strokes. */
function seenOf({ given, drawn }: Drawn): Float32Array {
  const side = CELLS / SEEN;
  const out = new Float32Array(SEEN * SEEN * FOUR);
  for (let y = 0; y < CELLS; y++) {
    for (let x = 0; x < CELLS; x++) {
      const at = y * CELLS + x;
      const to = (((y / side) | 0) * SEEN + ((x / side) | 0)) * FOUR;
      const clear = !given[at * 4 + 3];
      out[to + 3] += clear ? 255 : 0;
      for (let c = 0; c < 3; c++) {
        out[to + c] += clear ? drawn[at * 3 + c] : given[at * 4 + c];
      }
    }
  }
  return out.map((sum) => sum / (side * side));
}

/** The quilt chosen last for `ask`, when the drawing looks the same but for its size. */
function alike(ask: string, seen: Float32Array): Quilt | null {
  const before = last.get(ask);
  if (!before) return null;
  let sum = 0;
  let count = 0;
  for (let at = 0; at < seen.length; at += FOUR) {
    if (!seen[at + 3] && !before.seen[at + 3]) continue;
    let apart = 0;
    for (let c = at; c < at + FOUR; c++) {
      apart = Math.max(apart, Math.abs(seen[c] - before.seen[c]));
    }
    if (apart > ANYWHERE) return null;
    sum += apart;
    count++;
  }
  return sum <= ALIKE * count ? before.quilt : null;
}

/** Ms between looks whether what others work out is still wanted. */
const LOOK = 40;

/** Chooses both quilts, each on a file worker; here, where there is none. */
async function chosenFor(of: Drawn, live: () => boolean): Promise<Quilt> {
  let quilt: Quilt | null | undefined;
  const asked = Promise.all([
    quiltOnFiles('coarse', of),
    quiltOnFiles('fine', of),
  ]).then(
    ([coarse, fine]) => {
      quilt = joined(coarse, fine);
    },
    (error) => {
      console.warn(error);
      quilt = null;
    },
  );
  while (quilt === undefined) {
    await Promise.race([
      asked,
      new Promise((resolve) => setTimeout(resolve, LOOK)),
    ]);
    live();
  }
  return quilt ?? taken(quiltSteps(of), live);
}

/** A change to how places are chosen is another version: those kept stay as they are. */
const VERSION = '1';

/**
 * `picture` is what the model saw at its own size, `hole` where it drew (1),
 * and `filled` its drawing there: that comes back with `amount` (0–1) of the
 * photo's texture. `drawing` is asked for only when places are to be chosen.
 */
export async function textured(
  picture: Pixels,
  hole: Uint8Array,
  filled: Pixels,
  drawing: () => Drawn,
  {
    amount,
    ask,
    asker,
    check,
  }: {
    amount: number;
    /** Which hole it is, in the document's words. */
    ask: string;
    asker: Asker | undefined;
    /** Throws once it isn't wanted any more. */
    check: () => void;
  },
): Promise<Pixels> {
  const live = () => {
    check();
    return true;
  };
  const choose = async () => {
    const from = drawing();
    const seen = seenOf(from);
    const quilt = alike(ask, seen) ?? (await chosenFor(from, live));
    last.delete(ask);
    last.set(ask, { seen, quilt });
    for (const old of last.keys()) {
      if (last.size <= LAST) break;
      last.delete(old);
    }
    return quilt;
  };
  const quilt = await answered(
    {
      kind: 'quilt',
      item: 'erase',
      ask,
      named: VERSION,
      on: { width: CELLS, height: CELLS },
      hash: async () => {
        const { given, drawn, thin } = drawing();
        const all = new Uint8Array(given.length + drawn.length + thin.length);
        all.set(given);
        all.set(drawn, given.length);
        all.set(thin, given.length + drawn.length);
        return hex(await crypto.subtle.digest('SHA-256', all));
      },
      missing: '',
    },
    asker,
    QUILTS,
    choose,
  ).catch((error) => {
    // No model is needed for it: a picture looked back at has its own.
    if (error === NOT_KEPT) return choose();
    throw error;
  });
  return taken(laidSteps(quilt, picture, hole, filled, amount), live);
}
