import { asleep, pearl } from '../palette';

// Soft glowing dots, drawn from small pre-made sprites (one per tint), so
// nothing is a hard-edged hole. Made on first use: they need a document.

type Sprites = {
  soft: HTMLCanvasElement[];
  bright: HTMLCanvasElement[];
  /** The pastel pushed a little deeper, so colour reads on black. */
  tint: HTMLCanvasElement[];
  /** The orb asleep: grey, whatever the hue. */
  grey: HTMLCanvasElement[];
};

export type SpriteSet = keyof Sprites;

const COUNT = 24;
let made: Sprites | null = null;

function dot(color: (stop: number, alpha: number) => string) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d');
  if (context) {
    const glow = context.createRadialGradient(16, 16, 0, 16, 16, 16);
    glow.addColorStop(0, color(0, 1));
    glow.addColorStop(0.28, color(1, 0.75));
    glow.addColorStop(0.6, color(1, 0.16));
    glow.addColorStop(1, color(1, 0));
    context.fillStyle = glow;
    context.fillRect(0, 0, 32, 32);
  }
  return canvas;
}

function make(): Sprites {
  const tinted = (mix: number) =>
    Array.from({ length: COUNT }, (_, i) =>
      dot((stop, alpha) =>
        pearl(i / COUNT, alpha, stop === 0 ? mix + 0.3 : mix),
      ),
    );
  const grey = dot((_, alpha) => asleep(alpha));
  return {
    soft: tinted(0.05),
    bright: tinted(0.5),
    tint: tinted(-0.55),
    grey: Array.from({ length: COUNT }, () => grey),
  };
}

/** Draws one soft dot of `hue` (0…1, wrapping) at x, y with radius r. */
export function sprite(
  context: CanvasRenderingContext2D,
  hue: number,
  set: SpriteSet,
  x: number,
  y: number,
  r: number,
) {
  made ??= make();
  const index = Math.floor((((hue % 1) + 1) % 1) * COUNT) % COUNT;
  const image = made[set][index];
  if (image) context.drawImage(image, x - r, y - r, r * 2, r * 2);
}
