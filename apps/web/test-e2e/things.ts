import { pixelPng } from '@photo/test-assets';

/*
 * A photo of three things on white, told by their colors, 600 × 400: a
 * person (red) in a green shirt, a blue ball, a red box. What the models
 * stood in for (`found-models.ts`) find in it is known.
 */

type Place = [x: number, y: number];
type Rgb = [r: number, g: number, b: number];

const RED: Rgb = [200, 30, 30];
const GREEN: Rgb = [30, 140, 60];
const BLUE: Rgb = [40, 60, 200];

const inside = (
  x: number,
  y: number,
  [left, top, width, height]: readonly number[],
) => x >= left && x < left + width && y >= top && y < top + height;

const PERSON = [60, 60, 180, 300];
const SHIRT = [100, 160, 100, 100];
const BOX = [440, 60, 100, 80];
/** The ball's middle and radius. */
const BALL = [440, 280, 60];

export const THINGS = {
  /** The shirt: a point in it, its box, and the box of who wears it. */
  shirt: { at: [150, 200] as Place, part: SHIRT, whole: PERSON },
  ball: { at: [440, 280] as Place, part: [380, 220, 120, 120] },
  box: { at: [490, 100] as Place, part: BOX },
  nowhere: [300, 40] as Place,
};

function colorAt(x: number, y: number): Rgb {
  if (inside(x, y, SHIRT)) return GREEN;
  if (inside(x, y, PERSON) || inside(x, y, BOX)) return RED;
  return Math.hypot(x - BALL[0], y - BALL[1]) < BALL[2]
    ? BLUE
    : [255, 255, 255];
}

export const thingsPhoto = (name = 'things.png', scale = 1) => ({
  name,
  mimeType: 'image/png',
  buffer: pixelPng(600 * scale, 400 * scale, (px, py) =>
    colorAt(px / scale, py / scale),
  ),
});
