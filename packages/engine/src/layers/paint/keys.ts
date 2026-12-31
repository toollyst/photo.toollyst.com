import {
  pictureKey,
  settingsKey,
  strokeKeys,
} from '../../render/strokes/stroke-cache';
import type { PropsOf } from '../../schema';
import { paint, readsUnder } from './spec';

/*
 * Worker only. The keys a paint layer's drawings are kept by
 * (`render/strokes/stroke-cache.ts`), the same for both engines' strokes: the
 * picture's size and the symmetry make every stroke's copies, and a
 * stroke that reads the picture under the layer (a mixer brush sampling
 * all layers, an auto mask) reads `input` and `under` too.
 */

type Props = PropsOf<typeof paint.props>;

/** The keys of each run of the strokes (`strokeKeys`), for `engine`'s drawings. */
export function paintKeys(
  engine: string,
  props: Props,
  size: { width: number; height: number },
  input: object,
  under: object | null,
): string[] {
  const { strokes } = props;
  const base = `${engine} paint ${size.width}x${size.height} ${settingsKey(
    paint.props,
    props,
    'strokes',
  )}`;
  const reads = `${pictureKey(input)} ${pictureKey(under)}`;
  return strokeKeys(base, strokes, (index) =>
    readsUnder(strokes[index]) ? reads : '',
  );
}
