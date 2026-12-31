import { madeTip, madeTipName } from '../../brush/made-tips';

/*
 * A sampled brush tip (Photoshop's Define Brush Preset): a grayscale
 * picture of how much paint each spot of the tip lays. A small one is kept
 * in the brush's value as text ("<width>x<height>:<base64>"); a larger one
 * as an asset of the photo ("asset:<id>"), its paint the picture's alpha,
 * which each thread is given (`giveTip`) before a stroke is painted with
 * it. Either way a stroke draws the same on any device and with Undo.
 */

/** The longest side a tip kept as text has. */
export const TIP_SIDE = 128;
/** The longest side of one kept as an asset: as large as a brush gets. */
export const TIP_MOST = 5000;

export type Tip = { width: number; height: number; data: Uint8Array };

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const TIP = /^(\d{1,3})x(\d{1,3}):([A-Za-z0-9+/]+={0,2})$/;

/** Bytes as base64, without relying on btoa (not in every worker runtime). */
function base64Of(bytes: Uint8Array): string {
  let text = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const n =
      (bytes[i] << 16) | ((bytes[i + 1] ?? 0) << 8) | (bytes[i + 2] ?? 0);
    text +=
      B64[(n >> 18) & 63] +
      B64[(n >> 12) & 63] +
      (i + 1 < bytes.length ? B64[(n >> 6) & 63] : '=') +
      (i + 2 < bytes.length ? B64[n & 63] : '=');
  }
  return text;
}

/** A tip as kept text. */
export const encodeTip = ({ width, height, data }: Tip) =>
  `${width}x${height}:${base64Of(data)}`;

const REF = /^asset:([\w-]+)$/;

/** A tip kept as an asset, as a brush says it. */
export const tipOfAsset = (assetId: string) => `asset:${assetId}`;

/** The asset a tip is kept as; null for one kept as text. */
export const tipAsset = (text: string | undefined): string | null =>
  (text && REF.exec(text)?.[1]) || null;

/** The tips of assets this thread was given, the last used last. */
const given = new Map<string, Tip>();
/** What they may take together, in bytes, but for those just given. */
const MOST_GIVEN = 64 * 2 ** 20;

/** Has a tip kept as an asset at hand in this thread, from now until many others are. */
export function giveTip(assetId: string, tip: Tip) {
  given.delete(assetId);
  given.set(assetId, tip);
  let held = 0;
  for (const { data } of given.values()) held += data.length;
  for (const [id, { data }] of given) {
    if (held <= MOST_GIVEN || id === assetId) break;
    given.delete(id);
    held -= data.length;
  }
}

export const hasTip = (assetId: string) => given.has(assetId);

const smaller = new WeakMap<Tip, Tip>();

/** A tip half as large each way, each of its pixels the mean of those it covers. */
function halved(tip: Tip): Tip {
  const known = smaller.get(tip);
  if (known) return known;
  const width = Math.ceil(tip.width / 2);
  const height = Math.ceil(tip.height / 2);
  const data = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const top = 2 * y * tip.width;
    const under = 2 * y + 1 < tip.height ? top + tip.width : top;
    for (let x = 0; x < width; x++) {
      const left = 2 * x;
      const right = left + 1 < tip.width ? left + 1 : left;
      data[y * width + x] = Math.round(
        (tip.data[top + left] +
          tip.data[top + right] +
          tip.data[under + left] +
          tip.data[under + right]) /
          4,
      );
    }
  }
  const made = { width, height, data };
  smaller.set(tip, made);
  return made;
}

/** A tip no larger than it has to be to be laid `size` pixels wide: read between its pixels, a larger one would leave some of them out. */
export function tipFor(tip: Tip, size: number): Tip {
  let now = tip;
  while (Math.max(now.width, now.height) >= 2 * Math.max(1, size)) {
    now = halved(now);
  }
  return now;
}

const decoded = new Map<string, Tip | null>();

/** The tip kept as `text`, or null when it isn't one. */
export function decodeTip(text: string): Tip | null {
  const asset = tipAsset(text);
  if (asset) return given.get(asset) ?? null;
  const name = madeTipName(text);
  if (name) return madeTip(name);
  const known = decoded.get(text);
  if (known !== undefined) return known;
  const tip = readTip(text);
  if (decoded.size > 16) decoded.clear();
  decoded.set(text, tip);
  return tip;
}

function readTip(text: string): Tip | null {
  const match = TIP.exec(text);
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!width || !height || Math.max(width, height) > TIP_SIDE) return null;
  const body = match[3];
  const size = width * height;
  if (body.length !== Math.ceil(size / 3) * 4) return null;
  const data = new Uint8Array(size);
  let j = 0;
  for (let i = 0; i < body.length; i += 4) {
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const ch = body[i + k];
      n = (n << 6) | (ch === '=' ? 0 : B64.indexOf(ch));
    }
    for (const shift of [16, 8, 0])
      if (j < size) data[j++] = (n >> shift) & 255;
  }
  return { width, height, data };
}

/** Whether `text` is a kept tip. */
export const isTip = (text: unknown): text is string =>
  typeof text === 'string' &&
  (tipAsset(text) !== null || decodeTip(text) !== null);

/**
 * How much paint a tip lays at a spot of it (pixels from its top left,
 * between its pixels), 0–1; none past it.
 */
export function tipAt(tip: Tip, x: number, y: number): number {
  const fx = x - 0.5;
  const fy = y - 0.5;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = fx - x0;
  const ty = fy - y0;
  let sum = 0;
  for (let k = 0; k < 4; k++) {
    const sx = x0 + (k & 1);
    const sy = y0 + (k >> 1);
    if (sx < 0 || sy < 0 || sx >= tip.width || sy >= tip.height) continue;
    sum +=
      tip.data[sy * tip.width + sx] *
      (k & 1 ? tx : 1 - tx) *
      (k >> 1 ? ty : 1 - ty);
  }
  return sum / 255;
}

/**
 * A tip made of a picture (RGBA bytes), as Photoshop makes one: put on
 * white, the darker the more paint; cut to what it draws and made no
 * bigger than `most`. Null when it is all white or clear.
 */
export function tipFromPixels(
  {
    data,
    width,
    height,
  }: { data: Uint8ClampedArray; width: number; height: number },
  /** The longest side it may have. */
  most = TIP_SIDE,
): Tip | null {
  const paint = new Float32Array(width * height);
  let x0 = width;
  let y0 = height;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      const light =
        (0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]) / 255;
      const v = (data[p + 3] / 255) * (1 - light);
      paint[y * width + x] = v;
      if (v < 1 / 255) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1;
  const h = y1 - y0 + 1;
  const scale = Math.min(1, most / Math.max(w, h));
  const tw = Math.max(1, Math.round(w * scale));
  const th = Math.max(1, Math.round(h * scale));
  const out = new Uint8Array(tw * th);
  // Each tip pixel the mean of the pixels it covers.
  for (let ty = 0; ty < th; ty++) {
    const fromY = y0 + Math.floor((ty * h) / th);
    const toY = Math.max(fromY + 1, y0 + Math.floor(((ty + 1) * h) / th));
    for (let tx = 0; tx < tw; tx++) {
      const fromX = x0 + Math.floor((tx * w) / tw);
      const toX = Math.max(fromX + 1, x0 + Math.floor(((tx + 1) * w) / tw));
      let sum = 0;
      for (let y = fromY; y < toY; y++) {
        for (let x = fromX; x < toX; x++) sum += paint[y * width + x];
      }
      out[ty * tw + tx] = Math.round(
        (sum / ((toY - fromY) * (toX - fromX))) * 255,
      );
    }
  }
  return { width: tw, height: th, data: out };
}
