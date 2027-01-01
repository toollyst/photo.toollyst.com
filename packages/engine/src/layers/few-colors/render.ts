import {
  inColors,
  type Laid,
  type Mixing,
  shadesIn,
} from '../../adjust/few-colors/mix';
import { createCanvas, withPixels } from '../../render/canvas';
import { chosenTable, type Drawn, drawnAs } from '../../render/color-table';
import type { PropsOf } from '../../schema';
import type { LayerRenderer } from '../define';
import type { fewColors } from './spec';

type Props = PropsOf<typeof fewColors.props>;

/** Black where it is ink and white where it is paper, told by how light a pixel is; changes `data` into that gray. */
function inkAndPaper(
  data: Uint8ClampedArray,
  { level, ink, paper }: Props,
): Drawn {
  const add = 128 - level;
  for (let i = 0; i < data.length; i += 4) {
    const gray =
      0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2] + add;
    data[i] = gray;
    data[i + 1] = data[i];
    data[i + 2] = data[i];
  }
  return {
    table: [
      [0, 0, 0],
      [255, 255, 255],
    ],
    as: [drawnAs(ink), drawnAs(paper)],
  };
}

type Mixed = 'even' | 'woven';

/**
 * The smaller copy a hand changes the colors of, read and its shades laid
 * once: at the next move only the colors are another. One at a time.
 */
let held: {
  of: WeakRef<ImageBitmap>;
  mixing: Mixed;
  data: Uint8ClampedArray;
  laid: Laid;
} | null = null;

function heldOf(input: ImageBitmap, mixing: Mixed) {
  if (held?.of.deref() === input && held.mixing === mixing) return held;
  const { width, height } = input;
  const [canvas, context] = createCanvas(width, height);
  context.drawImage(input, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  canvas.width = 0;
  const laid = shadesIn({ data, width, height }, mixing);
  held = { of: new WeakRef(input), mixing, data, laid };
  return held;
}

/** Each pixel of `data` as what the color it is told in is drawn as. */
function drawIn(
  data: Uint8ClampedArray,
  at: Uint16Array,
  { table, as }: Drawn,
) {
  // A pixel a word, its red lowest; a see-through one is all nothing.
  const words = new Uint32Array(data.buffer, data.byteOffset, at.length);
  const drawn = Uint32Array.from({ length: table.length + 1 }, (_, i) => {
    const color = as[i];
    return color
      ? (255 << 24) | (color[2] << 16) | (color[1] << 8) | color[0]
      : 0;
  });
  for (let p = 0; p < at.length; p++) words[p] = drawn[at[p]];
}

export const renderFewColors: LayerRenderer<typeof fewColors.props> = (
  input,
  props,
  { scale },
) => {
  const { width, height } = input;
  const mixing = props.mixing as Mixing;
  const amount = props.amount / 100;
  const two = props.look === 'two';
  const chosen = (data: () => Uint8ClampedArray) =>
    chosenTable(input, data, {
      ...props,
      from: props.from as 'picture' | 'own',
      mixed: mixing !== 'none' && amount > 0,
    });
  if (scale < 1 && !two && (mixing === 'even' || mixing === 'woven')) {
    const { data, laid } = heldOf(input, mixing);
    const told = chosen(() => data);
    const [canvas, context] = createCanvas(width, height);
    const picture = context.createImageData(width, height);
    drawIn(
      picture.data,
      inColors({ data, width, height }, told.table, { mixing, amount, laid }),
      told,
    );
    context.putImageData(picture, 0, 0);
    return canvas;
  }
  return withPixels(input, (data) => {
    const told = two ? inkAndPaper(data, props) : chosen(() => data);
    if (!told.table.length) return;
    drawIn(
      data,
      inColors({ data, width, height }, told.table, { mixing, amount }),
      told,
    );
  });
};
