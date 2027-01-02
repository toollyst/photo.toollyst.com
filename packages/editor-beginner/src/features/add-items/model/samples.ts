import type { FormValues } from '@photo/engine';

/**
 * What a tile's small picture is drawn with, for the layers whose own
 * start changes little or nothing: enough to see what they do. Only the
 * picture: what is added starts as the menu says, or for a filter as
 * `starts.ts` does. By kind, or by the option of it that says what it
 * does (`distort:zigzag`); the rest are drawn as they start.
 */
export const SAMPLES: Readonly<Record<string, FormValues>> = {
  adjust: { saturation: 40, temperature: 35, contrast: 20 },
  tone: { highlights: -60, shadows: 70 },
  levels: { black: 40, white: 215 },
  curve: {
    curve: {
      rgb: [0, 0, 0.25, 0.12, 0.75, 0.88, 1, 1],
      red: [0, 0, 1, 1],
      green: [0, 0, 1, 1],
      blue: [0, 0, 1, 1],
    },
  },
  exposure: { exposure: 0.8, gamma: 0.8 },
  presence: { texture: 60, clarity: 80, dehaze: 40 },
  hue: { shift: 60, saturation: 30 },
  // Every color richer too, the blues darker: a turn of the hue alone
  // hardly shows on a photo of soft colors.
  mixer: {
    redHue: 60,
    orangeHue: 60,
    yellowHue: 80,
    greenHue: 80,
    aquaHue: -80,
    blueHue: 80,
    purpleHue: 80,
    magentaHue: 80,
    redSaturation: 100,
    orangeSaturation: 100,
    yellowSaturation: 100,
    greenSaturation: 100,
    aquaSaturation: 100,
    blueSaturation: 100,
    purpleSaturation: 100,
    magentaSaturation: 100,
    aquaLuminance: -80,
    blueLuminance: -80,
  },
  'color-grading': {
    shadowsHue: 200,
    shadowsSaturation: 100,
    midtonesHue: 30,
    midtonesSaturation: 100,
    highlightsHue: 45,
    highlightsSaturation: 100,
  },
  'brightness-contrast': { brightness: 60, contrast: 50 },
  'hue-saturation': {
    redsHue: 120,
    yellowsSaturation: 80,
    bluesLightness: -60,
  },
  'color-balance': {
    shadowsBlue: 80,
    midtonesRed: 80,
    highlightsBlue: -80,
  },
  'channel-mixer': { redRed: 0, redBlue: 100, blueBlue: 0, blueRed: 100 },
  calibration: { redHue: 100, greenHue: -100, blueHue: -100 },
  'selective-color': {
    method: 'absolute',
    redsCyan: 80,
    yellowsMagenta: 60,
    greensYellow: -80,
    cyansMagenta: 80,
    bluesCyan: -80,
    magentasYellow: 80,
  },
  // Skin and wood: the color it starts at, turned.
  'point-color': { hue: 120, saturation: 40, range: 100 },
  'lens-correction': { distortion: 60, vertical: -30 },
  'noise-reduction': {
    luminance: 100,
    luminanceDetail: 0,
    color: 100,
    colorDetail: 0,
  },
  // A tile is small: as they start, none of them would show.
  blur: { radius: 6 },
  'blur:average': {},
  'blur:surface': { radius: 8, edges: 40 },
  'blur:motion': { distance: 25 },
  'blur:path': { distance: 25 },
  'blur:spin': { spin: 40 },
  'blur:zoom': { zoom: 60 },
  'blur:tilt-shift': { radius: 8, focus: 8, fade: 15 },
  'blur:iris': { radius: 8, focus: 15, fade: 15 },
  // Sharp on the left, blurred on the right.
  'blur:field': {
    radius: 8,
    pins: [
      { x: 0.25, y: 0.5, blur: 0 },
      { x: 0.75, y: 0.5, blur: 100 },
    ],
  },
  median: { radius: 4 },
  sharpen: { amount: 250, radius: 2 },
  grain: { amount: 60 },
  // As it starts, its lines are thinner than a pixel here: all white.
  sketch: { detail: 2, darkness: 70 },
  // Alone, or with other photos open: always by the picture under it.
  displace: { from: 'under' },
  // Filters that at a tile's size look like the photo, or like a blur of it.
  'gallery:ocean-ripple': { strength: 100 },
  'gallery:sprayed-strokes': { strength: 100 },
  'gallery:smudge-stick': { size: 3, detail: 6, strength: 60 },
  'gallery:angled-strokes': { size: 6, angle: 30 },
  'gallery:crosshatch': { size: 2, strength: 100 },
  'gallery:water-paper': { size: 2 },
  'stylize:oil': { brush: 6 },
  // And those whose size hides what is under them on a tile.
  'gallery:texturizer': { size: 2 },
  'gallery:rough-pastels': { size: 2 },
  'gallery:underpainting': { size: 2 },
  'gallery:conte-crayon': { size: 2 },
  'gallery:chrome': { size: 2 },
  'gallery:bas-relief': { size: 2 },
  'gallery:neon-glow': { size: 2 },
};

/**
 * The layers whose tile keeps its icon: nothing can be shown truly before
 * they are set. NTSC changes only colors too strong for TV, a LUT is picked
 * from the ones kept, each in its own picture there, De-interlace mends
 * only the torn lines of a video still. One of a filter's by its own key.
 */
export const NO_PICTURE: ReadonlySet<string> = new Set([
  'ntsc',
  'lut',
  'deinterlace',
  // Drawing it would run its model for a look at the sheet.
  'blur:depth',
  // They move a tile's photo by a pixel or so at any of their settings
  // (E-13).
  'gallery:glass',
  'stylize:wind',
]);

/** A layer, or the option of it that says what it does: `gallery:glass`. */
const keyOf = (kind: string, option?: string) =>
  option ? `${kind}:${option}` : kind;

/** What a tile's picture is drawn with beside its start; none, its icon. */
export function sampleOf(
  kind: string,
  option?: string,
): FormValues | undefined {
  const key = keyOf(kind, option);
  if (NO_PICTURE.has(kind) || NO_PICTURE.has(key)) return undefined;
  return SAMPLES[key] ?? SAMPLES[kind] ?? {};
}
