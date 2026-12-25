/** How much firmer a soft edge gets at a contrast of 100. */
const FIRMEST = 10;

/** A mask (its bytes written over) with its soft edge made firmer about its half, `contrast` 0–100. */
export function firmer(
  data: Uint8Array<ArrayBuffer>,
  contrast: number,
): Uint8Array<ArrayBuffer> {
  if (!(contrast > 0)) return data;
  const by = 1 + (Math.min(100, contrast) / 100) * (FIRMEST - 1);
  const to = Uint8ClampedArray.from(
    { length: 256 },
    (_, value) => (value - 127.5) * by + 127.5,
  );
  for (let p = 0; p < data.length; p++) {
    const value = data[p];
    if (value && value < 255) data[p] = to[value];
  }
  return data;
}
