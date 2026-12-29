export type Rgba = readonly [number, number, number, number];

/** A picture of `width × height`, each pixel the color `at` gives, plus seeded noise of ± `noise`. */
export function picture(
  width: number,
  height: number,
  at: (x: number, y: number) => Rgba,
  noise = 0,
) {
  const rgba = new Uint8Array(width * height * 4);
  let seed = 7;
  const jitter = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return Math.round((seed / 0x7fffffff - 0.5) * 2 * noise);
  };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = at(x, y);
      const channels = [r, g, b].map((v) =>
        Math.max(0, Math.min(255, v + jitter())),
      );
      rgba.set([...channels, a], (y * width + x) * 4);
    }
  }
  return rgba;
}
