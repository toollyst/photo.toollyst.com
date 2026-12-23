import type { FormValues } from '@photo/engine';

/**
 * What a tile's small picture is drawn with, for the layers whose own
 * start changes little or nothing: enough to see what they do. Only the
 * picture: what is added starts as the menu says. By kind; the rest are
 * drawn as they are added.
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
  median: { radius: 4 },
  'lens-flare': { brightness: 200 },
  sharpen: { amount: 250, radius: 2 },
  grain: { amount: 60 },
  // As it starts, its lines are thinner than a pixel here: all white.
  sketch: { detail: 2, darkness: 70 },
  // Alone, or with other photos open: always by the picture under it.
  displace: { from: 'under' },
};

/**
 * The layers whose tile keeps its icon: nothing can be shown truly before
 * they are set. NTSC changes only colors too strong for TV, a LUT needs its
 * file, Match color follows the photo picked, De-interlace mends only the
 * torn lines of a video still.
 */
export const NO_PICTURE: ReadonlySet<string> = new Set([
  'ntsc',
  'lut',
  'match',
  'deinterlace',
]);
