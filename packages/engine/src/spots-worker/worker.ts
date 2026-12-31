import { spotDetail, spotShades } from '../core/color/spots';
import type { SpotsMessage, SpotsRequest } from './protocol';

/*
 * The spots worker: a photo's dust and specks as a picture in black and
 * white (`render/models/spots-view.ts` starts it and ends it).
 */

const scope = self as unknown as {
  postMessage(message: SpotsMessage, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<SpotsRequest>) => void) | null;
};

type Kept = { width: number; height: number; detail: Float32Array };
let kept: Kept | null = null;

function detailOf(picture: ImageBitmap): Kept {
  const { width, height } = picture;
  const context = new OffscreenCanvas(width, height).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) throw new Error('No canvas to read the picture on.');
  context.drawImage(picture, 0, 0);
  picture.close();
  const pixels = context.getImageData(0, 0, width, height);
  return { width, height, detail: spotDetail(pixels).detail };
}

scope.onmessage = async ({ data }) => {
  const { id, sensitivity } = data;
  try {
    if ('picture' in data) kept = detailOf(data.picture);
    if (!kept) throw new Error('There is no picture.');
    const { width, height, detail } = kept;
    const image = new ImageData(spotShades(detail, sensitivity), width, height);
    const view = await createImageBitmap(image);
    scope.postMessage({ id, view }, [view]);
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
