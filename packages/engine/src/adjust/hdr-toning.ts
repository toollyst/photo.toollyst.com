import { byteOfLinear, LINEAR_OF_BYTE } from '../core/color/color-space';
import { guidedFilter } from '../retouch/guided-filter';

/*
 * Photoshop's HDR Toning (Local Adaptation) on one picture: brightness in
 * stops split into a smooth base, judged over `radius` with edges kept as
 * `strength` asks, and the detail on it. The base is flattened or steepened
 * by `gamma` round its average, its dark and bright parts lifted or pulled
 * by `shadow` and `highlight`, the whole moved by `exposure`, and the detail
 * put back `detail` stronger. Colors keep their hue: each pixel is scaled
 * in linear light. Sizes are shares of the short side, so a preview and
 * the full photo come out alike. Pure, on RGBA bytes in place.
 */

export type HdrToning = {
  /** How large an area the base is judged over, % of the short side. */
  radius: number;
  /** 0–100: how sharply the base keeps to edges (high: fewer halos). */
  strength: number;
  /** 0.1–2: under 1 flattens the base (the HDR look), over 1 steepens it. */
  gamma: number;
  /** Stops, −5–5. */
  exposure: number;
  /** −100–300 %: how much stronger the detail comes back. */
  detail: number;
  /** −100–100: dark areas lifted or deepened. */
  shadow: number;
  /** −100–100: bright areas brightened or pulled back. */
  highlight: number;
};

/** Whether it changes anything. */
export const tonesHdr = (hdr: HdrToning) =>
  hdr.gamma !== 1 ||
  hdr.exposure !== 0 ||
  hdr.detail !== 0 ||
  hdr.shadow !== 0 ||
  hdr.highlight !== 0;

/** The darkest brightness counted, in stops below white. */
const FLOOR = -12;
/** Where Shadow and Highlight split the base: deep shadow at −8 stops, white at 0. */
const DEEP = -8;

export function hdrToning(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  hdr: HdrToning,
): void {
  if (!tonesHdr(hdr)) return;
  const count = width * height;
  const stops = new Float32Array(count);
  for (let p = 0; p < count; p++) {
    const i = p * 4;
    const light =
      0.2126 * LINEAR_OF_BYTE[data[i]] +
      0.7152 * LINEAR_OF_BYTE[data[i + 1]] +
      0.0722 * LINEAR_OF_BYTE[data[i + 2]];
    stops[p] = Math.max(FLOOR, Math.log2(light));
  }
  const radius = Math.max(
    1,
    Math.round((hdr.radius / 100) * Math.min(width, height)),
  );
  const soft = 0.05 + (1 - hdr.strength / 100);
  const [base] = guidedFilter(
    stops,
    [stops],
    width,
    height,
    radius,
    soft * soft,
  );
  let sum = 0;
  for (let p = 0; p < count; p++) sum += base[p];
  const middle = sum / count;
  const boost = 1 + hdr.detail / 100;
  for (let p = 0; p < count; p++) {
    // Where the base sits from deep shadow (0) to white (1).
    const t = Math.min(1, Math.max(0, (base[p] - DEEP) / -DEEP));
    const shaped =
      middle +
      (base[p] - middle) * hdr.gamma +
      (hdr.shadow / 100) * 2 * (1 - t) ** 2 +
      (hdr.highlight / 100) * t ** 2 +
      hdr.exposure;
    const moved = shaped + (stops[p] - base[p]) * boost;
    const gain = 2 ** (moved - stops[p]);
    const i = p * 4;
    data[i] = byteOfLinear(LINEAR_OF_BYTE[data[i]] * gain);
    data[i + 1] = byteOfLinear(LINEAR_OF_BYTE[data[i + 1]] * gain);
    data[i + 2] = byteOfLinear(LINEAR_OF_BYTE[data[i + 2]] * gain);
  }
}
