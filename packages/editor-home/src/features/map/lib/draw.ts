import {
  fromMap,
  type GeoPoint,
  type MapSize,
  type MapView,
  onMap,
  ringOnMap,
  worldOf,
  worldWidth,
} from '@photo/doc';

import { ROUGH, type Shore } from './land';

/*
 * The map's own pictures, drawn again each time it moves: the land and the
 * lines of the globe under everything, and over it (or over the streets)
 * the places kept, a track, and the photos, each its own dot. No photo
 * stands for others: where many are, their dots lie on each other.
 */

/** The colours, as the theme has them now. */
export type MapInk = {
  sea: string;
  land: string;
  line: string;
  word: string;
  dot: string;
  rim: string;
};

export function inkOf(element: Element): MapInk {
  const style = getComputedStyle(element);
  const token = (name: string) => style.getPropertyValue(name).trim();
  return {
    sea: token('--map-sea'),
    land: token('--map-land'),
    line: token('--map-line'),
    word: token('--map-word'),
    dot: token('--brand'),
    rim: token('--map-rim'),
  };
}

/** Nearer than the first the land fades; past the second it is gone. */
const FADES = [8.5, 10.5];

export function drawLand(
  context: CanvasRenderingContext2D,
  shores: readonly Shore[],
  view: MapView,
  size: MapSize,
  ink: MapInk,
) {
  const seen = Math.min(
    1,
    Math.max(0, (FADES[1] - view.zoom) / (FADES[1] - FADES[0])),
  );
  if (!seen) return;
  const wide = worldWidth(view);
  const middle = worldOf(view);
  const west = middle.x - size.width / 2 / wide;
  const north = middle.y - size.height / 2 / wide;
  const east = west + size.width / wide;
  const south = north + size.height / wide;
  const rough = ROUGH.findIndex(({ from }) => view.zoom >= from);
  context.save();
  context.globalAlpha = seen;
  context.fillStyle = ink.land;
  context.scale(wide, wide);
  context.translate(-west - 1, -north);
  // The world again on either side, where the map goes over the date line.
  for (const round of [-1, 0, 1]) {
    for (const shore of shores) {
      if (
        shore.east + round < west ||
        shore.west + round > east ||
        shore.south < north ||
        shore.north > south ||
        // Smaller than can be seen.
        (shore.east - shore.west) * wide < 1
      ) {
        continue;
      }
      context.fill(shore.drawn[rough], 'evenodd');
    }
    context.translate(1, 0);
  }
  context.restore();
}

const STEPS = [
  30, 15, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001,
  0.0005, 0.0002,
];

/** The least apart the globe's lines are, in px. */
const LINES_APART = 110;

const LINE_FONT = '10px ui-monospace, monospace';

/** The globe's lines, each saying its degrees: where one is with no streets, however near. */
export function drawGlobe(
  context: CanvasRenderingContext2D,
  view: MapView,
  size: MapSize,
  ink: MapInk,
) {
  const wide = worldWidth(view);
  const degree = wide / 360;
  const step = STEPS.findLast((each) => each * degree >= LINES_APART) ?? 30;
  const places = Math.max(0, Math.ceil(-Math.log10(step)));
  const word = (value: number, letters: string) => {
    const at = Math.abs(value).toFixed(places);
    return `${at}°${Number(at) ? letters[value < 0 ? 1 : 0] : ''}`;
  };
  context.strokeStyle = ink.line;
  context.fillStyle = ink.word;
  context.font = LINE_FONT;
  context.lineWidth = 1;
  context.beginPath();
  const words: [string, number, number][] = [];
  const half = size.width / 2 / degree;
  const from = Math.ceil((view.longitude - half) / step);
  const to = Math.floor((view.longitude + half) / step);
  for (let i = from; i <= to; i++) {
    const x = Math.round((i * step - view.longitude) * degree + size.width / 2);
    context.moveTo(x + 0.5, 0);
    context.lineTo(x + 0.5, size.height);
    const longitude = ((((i * step + 180) % 360) + 360) % 360) - 180;
    words.push([word(longitude, 'EW'), x + 4, 12]);
  }
  const top = fromMap(view, size, { x: 0, y: 0 }).latitude;
  const bottom = fromMap(view, size, { x: 0, y: size.height }).latitude;
  for (let i = Math.floor(top / step); i >= Math.ceil(bottom / step); i--) {
    const { y } = onMap(view, size, { ...view, latitude: i * step });
    context.moveTo(0, Math.round(y) + 0.5);
    context.lineTo(size.width, Math.round(y) + 0.5);
    words.push([word(i * step, 'NS'), 4, Math.round(y) - 4]);
  }
  context.stroke();
  for (const [text, x, y] of words) context.fillText(text, x, y);
}

/** One photo with a place. */
export type Dot = { id: string; place: GeoPoint; x: number; y: number };

export const dotOf = (id: string, place: GeoPoint): Dot => ({
  id,
  place,
  ...worldOf(place),
});

const NAME_FONT = '12px ui-sans-serif, system-ui, sans-serif';

/** What is within some km of a place, with its name. */
export function drawRing(
  context: CanvasRenderingContext2D,
  view: MapView,
  size: MapSize,
  place: GeoPoint & { km: number },
  name: string,
  isOn: boolean,
  ink: MapInk,
) {
  const ring = ringOnMap(view, size, place);
  const { x } = onMap(view, size, place);
  const top = Math.min(...ring.map((at) => at.y));
  const across = Math.max(...ring.map((at) => at.x)) - x;
  // Far off it is a speck: only its name is left, and then nothing.
  if (across < 3 && !isOn) return;
  context.beginPath();
  for (const at of ring) context.lineTo(at.x, at.y);
  context.closePath();
  context.globalAlpha = isOn ? 0.16 : 0.08;
  context.fillStyle = ink.dot;
  context.fill();
  context.globalAlpha = isOn ? 1 : 0.6;
  context.strokeStyle = ink.dot;
  context.lineWidth = isOn ? 2 : 1;
  context.stroke();
  context.globalAlpha = 1;
  if (!name || across < 14) return;
  context.font = NAME_FONT;
  context.textAlign = 'center';
  context.lineWidth = 3;
  context.strokeStyle = ink.sea;
  context.strokeText(name, x, Math.max(14, top - 6));
  context.fillStyle = ink.word;
  context.fillText(name, x, Math.max(14, top - 6));
  context.textAlign = 'start';
}

/** Where a tracklog went; it is off where it says nothing for long. */
export function drawTrack(
  context: CanvasRenderingContext2D,
  view: MapView,
  size: MapSize,
  /** Its points on the world's square, and when each was. */
  points: Float64Array,
  gap: number,
  ink: MapInk,
) {
  const wide = worldWidth(view);
  const middle = worldOf(view);
  context.beginPath();
  let lastX = Number.POSITIVE_INFINITY;
  let lastY = 0;
  let lastAt = Number.NEGATIVE_INFINITY;
  for (let i = 0; i < points.length; i += 3) {
    let across = points[i] - middle.x;
    across -= Math.round(across);
    const x = across * wide + size.width / 2;
    const y = (points[i + 1] - middle.y) * wide + size.height / 2;
    const at = points[i + 2];
    const isOff = at - lastAt > gap || Math.abs(x - lastX) > wide / 2;
    lastAt = at;
    if (!isOff && Math.abs(x - lastX) < 1.5 && Math.abs(y - lastY) < 1.5) {
      continue;
    }
    if (isOff) context.moveTo(x, y);
    else context.lineTo(x, y);
    lastX = x;
    lastY = y;
  }
  context.lineJoin = 'round';
  context.lineCap = 'round';
  context.strokeStyle = ink.rim;
  context.lineWidth = 5;
  context.stroke();
  context.strokeStyle = ink.dot;
  context.lineWidth = 2;
  context.stroke();
}

/** A dot as pixels, drawn once: how far its middle is from its corner, in them. */
type Stamp = { pixels: Uint32Array; side: number; half: number };

let stamps = new Map<string, Stamp>();

function stampOf(
  radius: number,
  isHollow: boolean,
  ink: MapInk,
  ratio: number,
) {
  const key = [radius, isHollow, ink.dot, ink.rim, ratio].join();
  const made = stamps.get(key);
  if (made) return made;
  const line = radius > 5 ? 2.5 : 1.5;
  const half = Math.ceil((radius + line) * ratio);
  const side = half * 2;
  const context = new OffscreenCanvas(side, side).getContext('2d', {
    willReadFrequently: true,
  });
  if (!context) return null;
  context.arc(half, half, radius * ratio, 0, Math.PI * 2);
  context.fillStyle = isHollow ? ink.rim : ink.dot;
  context.fill();
  context.lineWidth = line * ratio;
  context.strokeStyle = isHollow ? ink.dot : ink.rim;
  context.stroke();
  const { data } = context.getImageData(0, 0, side, side);
  const stamp = { pixels: new Uint32Array(data.buffer), side, half };
  // Another theme's, or another screen's, aren't asked for again.
  if (stamps.size > 24) stamps = new Map();
  stamps.set(key, stamp);
  return stamp;
}

/** One pixel over another, both with their own alpha. */
function over(top: number, under: number): number {
  const alpha = top >>> 24;
  if (under >>> 24 === 255) {
    // Two colours at a time: this is most of what there is to do.
    const rest = 255 - alpha;
    const redBlue =
      ((top & 0xff00ff) * alpha + (under & 0xff00ff) * rest) >>> 8;
    const green = ((top & 0xff00) * alpha + (under & 0xff00) * rest) >>> 8;
    return ((255 << 24) | (redBlue & 0xff00ff) | (green & 0xff00)) >>> 0;
  }
  const below = ((under >>> 24) * (255 - alpha)) / 255;
  const all = alpha + below;
  let mixed = Math.round(all) << 24;
  for (const shift of [0, 8, 16]) {
    const a = (top >>> shift) & 255;
    const b = (under >>> shift) & 255;
    mixed |= Math.round((a * alpha + b * below) / all) << shift;
  }
  return mixed >>> 0;
}

/** What the dots were put in last: thousands of them move each frame. */
let page: ImageData | null = null;

/**
 * The photos: a dot each; those picked are larger, and those a track would
 * place are hollow. Put down as pixels, not drawn: a canvas takes ten times
 * as long over five thousand of them. All that was there goes.
 */
export function drawDots(
  context: CanvasRenderingContext2D,
  view: MapView,
  size: MapSize,
  dots: readonly Dot[],
  ghosts: readonly Dot[],
  picked: ReadonlySet<string>,
  pointed: string | null,
  ink: MapInk,
) {
  const { width, height } = context.canvas;
  if (page?.width !== width || page.height !== height) {
    page = new ImageData(width, height);
  } else page.data.fill(0);
  const all = new Uint32Array(page.data.buffer);
  const ratio = width / size.width;
  const wide = worldWidth(view) * ratio;
  const middle = worldOf(view);
  // Far off, many are on one pixel: one of them is all that is seen.
  let done: Set<number>;
  const put = (dot: Dot, stamp: Stamp | null) => {
    if (!stamp) return;
    const { pixels, side, half } = stamp;
    let across = dot.x - middle.x;
    across -= Math.round(across);
    const left = Math.round(across * wide + width / 2) - half;
    const top = Math.round((dot.y - middle.y) * wide + height / 2) - half;
    if (left >= width || top >= height || left < -side || top < -side) return;
    const corner = (top + side) * (width + side) + left + side;
    if (done.has(corner)) return;
    done.add(corner);
    const endX = Math.min(side, width - left);
    const endY = Math.min(side, height - top);
    for (let y = Math.max(0, -top); y < endY; y++) {
      let to = (top + y) * width + left + Math.max(0, -left);
      let from = y * side + Math.max(0, -left);
      for (const end = y * side + endX; from < end; from++, to++) {
        const pixel = pixels[from];
        if (!(pixel >>> 24)) continue;
        all[to] =
          pixel >>> 24 === 255 || !all[to] ? pixel : over(pixel, all[to]);
      }
    }
  };
  for (const [these, isHollow] of [
    [dots, false],
    [ghosts, true],
  ] as const) {
    done = new Set();
    const plain = stampOf(4.5, isHollow, ink, ratio);
    const large: Dot[] = [];
    for (const dot of these) {
      if (picked.has(dot.id) || dot.id === pointed) large.push(dot);
      else put(dot, plain);
    }
    done = new Set();
    for (const dot of large) {
      put(dot, stampOf(dot.id === pointed ? 9 : 7, isHollow, ink, ratio));
    }
  }
  context.putImageData(page, 0, 0);
}
