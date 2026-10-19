import {
  BLACK,
  hueAt,
  mix,
  type Rgb,
  rgba,
  type ScenePalette,
  WHITE,
} from '../palette';

// Soft glowing dots, drawn from small pre-made sprites (one per hue), so
// nothing is a hard-edged hole. Made on first use for each theme's
// palette: they need a document.

type Sprites = {
  /** The orb's face and the water away from the words: the light, soft. */
  soft: HTMLCanvasElement[];
  /** The orb's rim and the water by the words: the colour, deeper. */
  tint: HTMLCanvasElement[];
  /** Crests and rings on the water: the most light. */
  bright: HTMLCanvasElement[];
  /** The water away from the words: nearly the board's own dots. */
  quiet: HTMLCanvasElement[];
  /** The orb asleep: one grey, whatever the hue. */
  grey: HTMLCanvasElement[];
};

export type SpriteSet = keyof Sprites;

const COUNT = 24;
const made = new WeakMap<ScenePalette, Sprites>();

/** A dot whose middle is `core` and whose edge `edge`. */
function dot(core: Rgb, edge: Rgb) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d');
  if (context) {
    const glow = context.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, rgba(core, 1));
    glow.addColorStop(0.28, rgba(edge, 0.75));
    glow.addColorStop(0.6, rgba(edge, 0.16));
    glow.addColorStop(1, rgba(edge, 0));
    context.fillStyle = glow;
    context.fillRect(0, 0, 32, 32);
  }
  return canvas;
}

/**
 * On dark, as the Dots prototype: the light mixed toward white (a negative
 * mix pushes it deeper, so colour reads on black). On light, colour lies
 * over the page and lifting toward white would vanish: more light there is
 * more colour, a little deeper.
 */
function make(palette: ScenePalette): Sprites {
  const set = (look: (hue: Rgb) => [Rgb, Rgb]) =>
    Array.from({ length: COUNT }, (_, i) => {
      const [core, edge] = look(hueAt(palette, i / COUNT));
      return dot(core, edge);
    });
  const pearl = (core: number, edge: number) => (hue: Rgb) =>
    [mix(hue, WHITE, core), mix(hue, WHITE, edge)] as [Rgb, Rgb];
  const deeper = (hue: Rgb, k: number) => mix(hue, BLACK, k * 0.35);
  const grey = dot(palette.asleep, palette.asleep);
  const asleep = Array.from({ length: COUNT }, () => grey);
  if (palette.glow) {
    return {
      soft: set(pearl(0.35, 0.05)),
      tint: set(pearl(-0.25, -0.55)),
      bright: set(pearl(0.8, 0.5)),
      quiet: set(pearl(0.35, 0.05)),
      grey: asleep,
    };
  }
  return {
    soft: set((hue) => [deeper(hue, 0.3), hue]),
    tint: set((hue) => [deeper(hue, 0.2), hue]),
    bright: set((hue) => [deeper(hue, 0.6), deeper(hue, 0.25)]),
    quiet: set((hue) => {
      const quiet = mix(hue, palette.quiet, 0.65);
      return [quiet, quiet];
    }),
    grey: asleep,
  };
}

/** Draws one soft dot of `hue` (0…1, wrapping) at x, y with radius r. */
export function sprite(
  context: CanvasRenderingContext2D,
  palette: ScenePalette,
  hue: number,
  set: SpriteSet,
  x: number,
  y: number,
  r: number,
) {
  let sprites = made.get(palette);
  if (!sprites) {
    sprites = make(palette);
    made.set(palette, sprites);
  }
  const index = Math.floor((((hue % 1) + 1) % 1) * COUNT) % COUNT;
  const image = sprites[set][index];
  if (image) context.drawImage(image, x - r, y - r, r * 2, r * 2);
}
