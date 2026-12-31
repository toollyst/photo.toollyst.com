/** The rows of a mask read at once: a large one is never whole as RGBA. */
const ROWS = 512;

/** Worker only. Reads a mask canvas by bands of rows, RGBA, from the top. */
export function readBands(
  canvas: OffscreenCanvas,
  read: (data: Uint8ClampedArray, top: number, rows: number) => void,
) {
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is not available.');
  const { width, height } = canvas;
  for (let top = 0; top < height; top += ROWS) {
    const rows = Math.min(ROWS, height - top);
    read(context.getImageData(0, top, width, rows).data, top, rows);
  }
}

/** Worker only. A mask canvas's alpha, a byte a pixel. */
export function maskBytes(canvas: OffscreenCanvas): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(canvas.width * canvas.height);
  let p = 0;
  readBands(canvas, (data) => {
    for (let i = 3; i < data.length; i += 4, p++) bytes[p] = data[i];
  });
  return bytes;
}
