import type { Size } from '../core/types';
import type { RenderContext } from '../layers/define';
import { PP_OCR_KOREAN } from '../models/catalog';
import { KOREAN_LETTERS } from '../reading/alphabet';
import { inkOf } from '../reading/ink';
import { readLetters, withSpaces } from '../reading/letters';
import {
  joined,
  type LineRules,
  type TextBox,
  textLines,
} from '../reading/lines';
import { type Strip, stripOf } from '../reading/strip';
import { tiltOf } from '../reading/tilt';
import type { WordLine } from '../reading/words';
import { breath } from './breath';
import { createCanvas } from './canvas';
import { rememberedOf } from './models/model-answers';
import { imagenetPlanes } from './models/model-input';
import { onnxSession } from './models/onnx';

/*
 * Worker only. The lines of text in a picture (the `words` item's models,
 * from the device's model store): one graph finds them on a copy of the
 * picture, the other reads each off the picture itself, set level. Asked
 * once for a picture.
 */

/** The model's graphs, by their file in the catalog entry. */
const [FINDER, READER] = [0, 1];
/** The longest side lines are looked for on, in steps of 32 pixels: letters 12 pixels tall there are found. */
const SIDE = 1600;
const STEP = 32;
/** The finder's own settings (`inference.yml`: `DBPostProcess`). */
const RULES: LineRules = { inside: 0.2, sure: 0.45, grow: 1.4, least: 3 };
/** How tall the reader takes a line, and the widest it takes one. */
const HIGH = 48;
const WIDEST = 3200;
/** Less sure of its letters than this, it is no text. */
const SURE = 0.5;
/** How much of what is round a line its ink is told from, in heights of it. */
const RIM = 0.15;

const LOADING = 'Loading the text model…';
const READING = 'Reading the text…';
const MISSING =
  'Couldn’t load the text model. Check your connection and try again.';

async function opened(file: number, status: RenderContext['status']) {
  const loaded = await onnxSession('words', status, LOADING, file).catch(
    () => null,
  );
  if (!loaded) throw new Error(MISSING);
  if (loaded.model !== PP_OCR_KOREAN.id) {
    throw new Error('This text model is not supported.');
  }
  return loaded;
}

/** A line of the picture, level and `high` pixels tall. */
export function lineStrip(
  picture: ImageBitmap,
  line: TextBox,
  high: number,
  most: number,
): Strip {
  const turn = (line.angle * Math.PI) / 180;
  const [cos, sin] = [Math.abs(Math.cos(turn)), Math.abs(Math.sin(turn))];
  const half = {
    x: (line.width * cos + line.height * sin) / 2 + 2,
    y: (line.width * sin + line.height * cos) / 2 + 2,
  };
  const left = Math.max(0, Math.floor(line.x - half.x));
  const top = Math.max(0, Math.floor(line.y - half.y));
  const width = Math.min(picture.width, Math.ceil(line.x + half.x)) - left;
  const height = Math.min(picture.height, Math.ceil(line.y + half.y)) - top;
  if (width < 1 || height < 1) {
    return { data: new Uint8ClampedArray(4 * high), width: 1, height: high };
  }
  const [canvas, context] = createCanvas(width, height);
  // On white, as the models saw the clear parts of what they learned from.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, width, height);
  context.drawImage(picture, -left, -top);
  const { data } = context.getImageData(0, 0, width, height);
  canvas.width = 0;
  return stripOf(
    { data, width, height },
    { ...line, x: line.x - left, y: line.y - top },
    high,
    most,
  );
}

/** Where the lines are, in the picture's own pixels. */
async function linesOf(
  picture: ImageBitmap,
  status: RenderContext['status'],
): Promise<TextBox[]> {
  const { ort, session } = await opened(FINDER, status);
  status(READING);
  const scale = Math.min(1.5, SIDE / Math.max(picture.width, picture.height));
  const side = (length: number) =>
    Math.max(STEP, Math.round((length * scale) / STEP) * STEP);
  const on: Size = {
    width: side(picture.width),
    height: side(picture.height),
  };
  const planes = imagenetPlanes(
    picture,
    on.width,
    on.height,
    undefined,
    'high',
  );
  const answers = await session.run({
    [session.inputNames[0]]: new ort.Tensor('float32', planes, [
      1,
      3,
      on.height,
      on.width,
    ]),
  });
  const sure = answers[session.outputNames[0]];
  const kx = picture.width / on.width;
  const ky = picture.height / on.height;
  return joined(textLines(sure.data, on.width, on.height, RULES)).map(
    (line) => ({
      x: line.x * kx,
      y: line.y * ky,
      // The two scales are the same but for a rounding to the step.
      width: line.width * kx,
      height: line.height * ky,
      angle: line.angle,
    }),
  );
}

async function readLine(
  picture: ImageBitmap,
  line: TextBox,
  status: RenderContext['status'],
): Promise<WordLine | null> {
  const { ort, session } = await opened(READER, status);
  const { data, width } = lineStrip(picture, line, HIGH, WIDEST);
  const count = HIGH * width;
  const planes = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    // Blue first, as it learned them.
    for (let c = 0; c < 3; c++) {
      planes[c * count + i] = data[i * 4 + 2 - c] / 127.5 - 1;
    }
  }
  const answers = await session.run({
    [session.inputNames[0]]: new ort.Tensor('float32', planes, [
      1,
      3,
      HIGH,
      width,
    ]),
  });
  const said = answers[session.outputNames[0]];
  const read = readLetters(said.data, said.dims[1], KOREAN_LETTERS);
  if (!read.text || read.sure < SURE) return null;
  const rim = Math.round(HIGH * RIM);
  const ink = inkOf(
    lineStrip(
      picture,
      { ...line, height: line.height * (1 + 2 * RIM) },
      HIGH + 2 * rim,
      WIDEST,
    ),
    rim,
  );
  const { text, sure } = ink ? withSpaces(read, ink) : read;
  // Most lines are level, or upright: this one too, unless it shows it isn't.
  const level = Math.round(line.angle / 90) * 90 - line.angle;
  return {
    ...line,
    angle: line.angle + (ink ? tiltOf(ink, level) : 0),
    text,
    sure,
  };
}

async function words(
  picture: ImageBitmap,
  status: RenderContext['status'],
): Promise<WordLine[]> {
  const read: WordLine[] = [];
  for (const line of await linesOf(picture, status)) {
    // Whoever else waits on this worker is answered between two lines.
    await breath();
    const said = await readLine(picture, line, status);
    if (said) read.push(said);
  }
  return read;
}

const known = rememberedOf<WordLine[]>('words');

/** The lines of text in the picture, from the top, each with what it says. */
export const cachedWords = (
  picture: ImageBitmap,
  status: RenderContext['status'],
): Promise<WordLine[]> => known.of(picture, '', () => words(picture, status));
