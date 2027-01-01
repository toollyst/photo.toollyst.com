/*
 * AutoCAD's 255 numbered colors: nine named ones, 24 hues of ten shades
 * each, and six grays.
 */

const NAMED = [
  '#ff0000',
  '#ffff00',
  '#00ff00',
  '#00ffff',
  '#0000ff',
  '#ff00ff',
  // White on a dark screen, and ink on paper: a drawing opens on paper.
  '#000000',
  '#808080',
  '#c0c0c0',
];
const GRAYS = [0, 0x2d, 0x5b, 0x89, 0xb7, 0xb3];
/** How bright each pair of a hue's shades is, and how pale the second of it. */
const SHADES = [255, 165, 127, 76, 38];
const PALE = 1 / 2;

const byte = (value: number) =>
  Math.floor(value + 1e-6)
    .toString(16)
    .padStart(2, '0');

const hexOf = (number: number) => `#${number.toString(16).padStart(6, '0')}`;

/** A numbered color, 1–255. */
export function indexedColor(index: number): string {
  if (index >= 1 && index <= 9) return NAMED[index - 1];
  if (index >= 250 && index <= 255) {
    const gray = GRAYS[index - 250];
    return hexOf((gray << 16) | (gray << 8) | gray);
  }
  if (index < 10 || index > 249) return NAMED[6];
  const hue = Math.floor((index - 10) / 10) * 15;
  const shade = (index - 10) % 10;
  const bright = SHADES[shade >> 1];
  // A pale one has half of the way to gray in what it lacks.
  const least = shade % 2 ? PALE : 0;
  const channel = (from: number) => {
    const turn = (((hue - from) % 360) + 360) % 360;
    const away = Math.min(turn, 360 - turn);
    const full = away <= 60 ? 1 : away >= 120 ? 0 : (120 - away) / 60;
    return byte(bright * (least + (1 - least) * full));
  };
  return `#${channel(0)}${channel(120)}${channel(240)}`;
}

/** A color said whole (code 420). */
export const trueColor = (value: number) => hexOf(value & 0xffffff);
