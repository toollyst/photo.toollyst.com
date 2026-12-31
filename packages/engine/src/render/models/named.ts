import type { RenderContext } from '../../layers/define';
import { OWLV2_WORDS } from '../../models/catalog';
import {
  type NamedThing,
  type SeenThings,
  seenThings,
  thingsNamed,
  toLengthOne,
} from '../../selection/named/found';
import { inEnglish } from '../../selection/named/korean';
import { type WordPieces, wordPieces } from '../../selection/named/tokens';
import { createCanvas } from '../canvas';
import { type Asker, answered } from './answering';
import { rememberedOf } from './model-answers';
import { pixelsHash, planesKept } from './model-pictures';
import { modelText, onnxSession } from './onnx';

/*
 * Worker only. Things in a picture by their name (the `names` item's
 * model, from the device's model store): one graph looks at the picture,
 * once, whatever is asked of it after, and what it saw is kept with the
 * photo; the other reads the words, in a few hundredths of a second.
 */

const ITEM = 'names';
/** The model's graphs and its list, by their file in the catalog entry. */
const [LOOK, WORDS, MERGES] = [0, 1, 2];
/** The square the picture is shown in, at its top left, and what is round it: grey. */
const SIDE = 960;
const GREY = '#808080';
/** The pieces a name may be of. */
const PIECES_MOST = 64;
/** What the model was trained on standardised by (CLIP's). */
const MEAN = [0.48145466, 0.4578275, 0.40821073];
const STD = [0.26862954, 0.26130258, 0.27577711];

const LOADING = 'Loading the model that knows names…';
const MISSING =
  'Couldn’t load the model that knows names. Check your connection and try again.';

async function opened(file: number, status: RenderContext['status']) {
  const loaded = await onnxSession(ITEM, status, LOADING, file).catch(
    () => null,
  );
  if (!loaded) throw new Error(MISSING);
  if (loaded.model !== OWLV2_WORDS.id) {
    throw new Error('This model of names is not supported.');
  }
  return loaded;
}

/** The picture as the model takes it. */
function shownPlanes(input: ImageBitmap): Float32Array {
  const scale = SIDE / Math.max(input.width, input.height);
  const [canvas, context] = createCanvas(SIDE, SIDE);
  context.fillStyle = GREY;
  context.fillRect(0, 0, SIDE, SIDE);
  context.imageSmoothingQuality = 'high';
  context.drawImage(input, 0, 0, input.width * scale, input.height * scale);
  const { data } = context.getImageData(0, 0, SIDE, SIDE);
  canvas.width = 0;
  const count = SIDE * SIDE;
  const planes = new Float32Array(3 * count);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) {
      planes[c * count + i] = (data[i * 4 + c] / 255 - MEAN[c]) / STD[c];
    }
  }
  return planes;
}

async function lookedAt(
  input: ImageBitmap,
  status: RenderContext['status'],
): Promise<SeenThings> {
  const { ort, session } = await opened(LOOK, status);
  status('Looking at the photo…');
  const said = await session.run({
    [session.inputNames[0]]: new ort.Tensor('float32', shownPlanes(input), [
      1,
      3,
      SIDE,
      SIDE,
    ]),
  });
  return seenThings(
    {
      boxes: said.pred_boxes.data,
      looks: said.image_class_embeds.data,
      shift: said.logit_shift.data,
      scale: said.logit_scale.data,
      thing: said.objectness_logits.data,
    },
    input,
  );
}

const looks = rememberedOf<SeenThings>(ITEM);

/** How what was seen is kept. */
const SEEN = planesKept<SeenThings>({
  to: ({ count, numbers, ...planes }) => ({
    about: { count, numbers },
    planes,
  }),
  from({ about, planes }) {
    const { count, numbers } = about as SeenThings;
    const { boxes, looks, shift, scale } = planes;
    if (
      !(boxes instanceof Float32Array) ||
      !(looks instanceof Float32Array) ||
      !(shift instanceof Float32Array) ||
      !(scale instanceof Float32Array) ||
      boxes.length !== count * 4 ||
      looks.length !== count * numbers
    ) {
      throw new Error('not of things');
    }
    return { count, numbers, boxes, looks, shift, scale };
  },
});

/** What is in the picture, remembered for this input, and kept with the photo that asks. */
function cachedLooks(
  input: ImageBitmap,
  status: RenderContext['status'],
  asker?: Asker,
): Promise<SeenThings> {
  const find = () => looks.of(input, '', () => lookedAt(input, status));
  if (!asker) return find();
  return answered(
    {
      kind: ITEM,
      item: ITEM,
      on: input,
      hash: () => pixelsHash(input),
      missing: MISSING,
    },
    asker,
    SEEN,
    find,
  );
}

/** The words asked last, as the model has them: few, each a name's 512 numbers. */
const read = new Map<string, Promise<Float32Array>>();
const READ_MOST = 200;
let pieces: Promise<WordPieces> | null = null;

async function readWords(
  words: string,
  status: RenderContext['status'],
): Promise<Float32Array> {
  const { ort, session } = await opened(WORDS, status);
  pieces ??= modelText(ITEM, MERGES).then(wordPieces);
  pieces.catch(() => {
    pieces = null;
  });
  const ids = (await pieces).of(words, PIECES_MOST);
  const asked = (value: (id: number) => bigint) =>
    new ort.Tensor('int64', BigInt64Array.from(ids, value), [1, ids.length]);
  const said = await session.run({
    input_ids: asked(BigInt),
    attention_mask: asked(() => 1n),
  });
  return toLengthOne(said.text_embeds.data);
}

/** The things in a picture called so, in any of the model's languages; none when there are none. */
export async function namedIn(
  input: ImageBitmap,
  words: string,
  status: RenderContext['status'],
  asker?: Asker,
): Promise<NamedThing[]> {
  const seen = await cachedLooks(input, status, asker);
  const asked = inEnglish(words) ?? words;
  let word = read.get(asked);
  if (!word) {
    word = readWords(asked, status);
    read.set(asked, word);
    word.catch(() => read.delete(asked));
    for (const old of read.keys()) {
      if (read.size <= READ_MOST) break;
      read.delete(old);
    }
  }
  return thingsNamed(seen, await word);
}
