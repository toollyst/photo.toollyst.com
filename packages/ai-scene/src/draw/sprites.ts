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
  /** The orb's face and inner dots: the hue, lifted. */
  face: HTMLCanvasElement[];
  /** The orb's rim and the water by the words: the hue itself. */
  rim: HTMLCanvasElement[];
  /** Crests and rings on the water: the most light. */
  bright: HTMLCanvasElement[];
  /** The water away from the words: nearly the board's own dots. */
  quiet: HTMLCanvasElement[];
  /** The orb asleep: the hue all but gone into its grey. */
  asleep: HTMLCanvasElement[];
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
 * On dark, light adds up: the face and the crests lift toward white. On
 * light, colour lies over the page and lifting toward white would vanish:
 * more light there is more colour, a little deeper.
 */
function make(palette: ScenePalette): Sprites {
  const set = (look: (hue: Rgb) => [Rgb, Rgb]) =>
    Array.from({ length: COUNT }, (_, i) => {
      const [core, edge] = look(hueAt(palette, i / COUNT));
      return dot(core, edge);
    });
  const lift = (hue: Rgb, k: number) =>
    palette.glow ? mix(hue, WHITE, k) : mix(hue, BLACK, k * 0.35);
  return {
    face: set((hue) => [lift(hue, 0.3), hue]),
    rim: set((hue) => [lift(hue, 0.2), hue]),
    bright: set((hue) => [lift(hue, 0.6), lift(hue, 0.25)]),
    quiet: set((hue) => {
      const grey = mix(hue, palette.quiet, 0.65);
      return [grey, grey];
    }),
    asleep: set((hue) => {
      const grey = mix(hue, palette.asleep, 0.8);
      return [lift(grey, 0.15), grey];
    }),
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
