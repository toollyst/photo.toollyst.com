import { inColors, type Mixing } from '../../adjust/few-colors/mix';
import { withPixels } from '../../render/canvas';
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

export const renderFewColors: LayerRenderer<typeof fewColors.props> = (
  input,
  props,
  { scale },
) =>
  withPixels(input, (data) => {
    const { table, as } =
      props.look === 'two'
        ? inkAndPaper(data, props)
        : chosenTable(input, () => data, {
            ...props,
            from: props.from as 'picture' | 'own',
            mixed: props.mixing !== 'none' && props.amount > 0,
          });
    if (!table.length) return;
    const { width, height } = input;
    const at = inColors({ data, width, height }, table, {
      mixing: props.mixing as Mixing,
      amount: props.amount / 100,
      quick: scale < 1,
    });
    // A pixel a word, its red lowest; a see-through one is all nothing.
    const words = new Uint32Array(data.buffer, data.byteOffset, at.length);
    const drawn = Uint32Array.from({ length: table.length + 1 }, (_, i) => {
      const color = as[i];
      return color
        ? (255 << 24) | (color[2] << 16) | (color[1] << 8) | color[0]
        : 0;
    });
    for (let p = 0; p < at.length; p++) words[p] = drawn[at[p]];
  });
