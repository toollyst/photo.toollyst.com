/** Whether a file is a video this reads. */
export const isVideoFile = (file: { name: string; type: string }) =>
  file.type.startsWith('video/') ||
  /\.(mp4|m4v|mov|webm|mkv|ts|mts|m2ts)$/i.test(file.name);

function drawnOn(frame: ImageBitmap) {
  const canvas = new OffscreenCanvas(frame.width, frame.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This device can’t draw a canvas.');
  context.drawImage(frame, 0, 0);
  return { canvas, context };
}

/** A frame as a PNG file, for an asset that is kept. */
export const framePng = (frame: ImageBitmap): Promise<Blob> =>
  drawnOn(frame).canvas.convertToBlob({ type: 'image/png' });

/** Before a BMP's pixels: the file's header, and a V4 one that says where each channel is. */
const HEAD = 14 + 108;

/** A frame as a file for a moment only, its pixels as they are: nothing is compressed for one that is read once. */
export function frameBmp(frame: ImageBitmap): Blob {
  const { width, height } = frame;
  const { data } = drawnOn(frame).context.getImageData(0, 0, width, height);
  const head = new DataView(new ArrayBuffer(HEAD));
  head.setUint16(0, 0x424d);
  head.setUint32(2, HEAD + data.byteLength, true);
  head.setUint32(10, HEAD, true);
  head.setUint32(14, 108, true);
  head.setInt32(18, width, true);
  // From the top down.
  head.setInt32(22, -height, true);
  head.setUint16(26, 1, true);
  head.setUint16(28, 32, true);
  // Channels by the masks that follow: red, green, blue, alpha.
  head.setUint32(30, 3, true);
  head.setUint32(34, data.byteLength, true);
  [0xff, 0xff00, 0xff0000, 0xff000000].forEach((mask, i) => {
    head.setUint32(54 + i * 4, mask, true);
  });
  // 'sRGB'.
  head.setUint32(70, 0x73524742, true);
  return new Blob([head, data], { type: 'image/bmp' });
}
