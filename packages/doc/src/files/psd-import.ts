import {
  type Artboard,
  clamp,
  type FormValues,
  FULL_PLACEMENT,
  GLOBAL_LIGHT,
  GOOGLE_FONTS,
  hasItalics,
  LINE_SEPARATOR,
  lutFileBytes,
  type PathData,
  type Placement,
  parseCube,
  reverseSubpath,
  type Size,
  WARP_STYLES,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { maskValues } from '../area/area';
import { setArtboards } from '../canvas/artboards';
import type { PhotoDocument, Step, StepGroup } from '../document';
import { type Edit, toolStep } from '../edit';
import { type GlobalLight, usesGlobalLight } from '../layers/global-light';
import { placePath, turnedPlacement } from '../layers/place';
import { BOARD_TOOL } from '../read';
import { BITMAP_TOOL, bitmapStep } from '../retouch/bake';
import { pointTextValues, weightFor } from '../vector/svg-import';
import {
  blendFromPsd,
  colorFromPsd,
  type PsdFile,
  type PsdLayer,
  type PsdMask,
  type PsdPattern,
  type PsdPixels,
  type PsdText,
  type PsdTextStyle,
} from './psd';
import { adjustmentFromPsd, type PsdAdjustment } from './psd-adjust';
import { smartFiltersFromPsd } from './psd-filters';
import { pathOfPsd } from './psd-paths';
import {
  layOfPattern,
  patternKey,
  patternsHeld,
  patternsOf,
} from './psd-pattern';
import {
  fillLayerFromPsd,
  isFillLayer,
  isShapeLayer,
  isSoftShape,
  type PatternIn,
  shapeValues,
} from './psd-shape';
import { type PsdSmart, smartObjectOf, smartPlacement } from './psd-smart';
import { blendIfFromPsd, styleFromPsd } from './psd-style';

/*
 * A Photoshop file opened as layers (F4a). Each layer at the top of the
 * file becomes a layer here (a board): a group with what is in it, a
 * single layer on a board of its own. A group in a group is a layer in
 * that layer, to any depth, with its own opacity, blend, mask, style and
 * visibility; a layer in a group with a layer style is a layer of its own
 * in it. Pixel layers are Pixels (their pixels kept as assets by the
 * window first: `psdPixels` says which), text is text when its font and
 * look can be set the same way, else its pixels. Opacity, blend,
 * visibility, layer masks (pixel masks), vector masks and clipping masks
 * come with them, and layer styles (`psd-style.ts`). An adjustment layer
 * is an adjustment layer here (a layer that starts from what is under it)
 * with the adjustments that do the same (`psd-adjust.ts`), and a shape
 * layer a path layer, its vector mask its outline (`psd-shape.ts`). What does not come in
 * is said in plain words (`skipped`), as an SVG import does.
 */

/** A layer's place in the file: indexes from the top level, `0/2/1`. */
type Key = string;

/**
 * What an import keeps as assets, by key: a layer's pixels, a layer
 * mask's, a smart object's, a pattern's, and a color lookup's .cube table.
 */
export type PsdPicture =
  | { key: Key; kind: 'layer'; layer: PsdLayer; box: PsdBox }
  | { key: Key; kind: 'mask'; mask: PsdMask }
  | { key: Key; kind: 'smart'; smart: PsdSmart }
  | { key: Key; kind: 'pattern'; pattern: PsdPattern }
  | PsdLut;

/** A color lookup's .cube file, kept as its table (`psdLutBytes`). */
export type PsdLut = { key: Key; kind: 'lut'; name: string; cube: Uint8Array };

/**
 * A color lookup's table as an asset's bytes (`LUT_FILE_TYPE`): the
 * file's own grid in floats (RT-97); null when the file doesn't read.
 */
export function psdLutBytes(picture: PsdLut): Uint8Array | null {
  try {
    return lutFileBytes(parseCube(picture.cube));
  } catch {
    return null;
  }
}

/** A box in pixels of the file. */
export type PsdBox = { x: number; y: number; width: number; height: number };

/** The share of the file the smallest Pixels box takes (a placement's smallest side). */
const MIN_BOX = 0.01;

/** Grows `[from, from + size)` to `least` about its middle. */
function grown(from: number, size: number, least: number): [number, number] {
  if (size >= least) return [from, size];
  return [from - Math.floor((least - size) / 2), least];
}

/**
 * The box a layer's pixels are kept in: its own, grown about its middle
 * to the smallest a box can be (clear around), so they are never stretched.
 */
export function pixelsBox(layer: PsdLayer, file: Size): PsdBox | null {
  const left = layer.left ?? 0;
  const top = layer.top ?? 0;
  const width = (layer.right ?? left) - left;
  const height = (layer.bottom ?? top) - top;
  if (width <= 0 || height <= 0) return null;
  const [x, w] = grown(left, width, Math.ceil(file.width * MIN_BOX));
  const [y, h] = grown(top, height, Math.ceil(file.height * MIN_BOX));
  return { x, y, width: w, height: h };
}

const hasBox = (box: Pick<PsdMask, 'top' | 'left' | 'bottom' | 'right'>) =>
  (box.right ?? 0) > (box.left ?? 0) && (box.bottom ?? 0) > (box.top ?? 0);

/**
 * A layer's pixel mask in use. Where there is a vector mask too, the file's
 * own `mask` is what the two make (or the vector one drawn): only what was
 * painted is taken, and the vector mask comes in as one.
 */
function pixelMaskOf({ mask, realMask, vectorMask }: PsdLayer): PsdMask | null {
  const painted =
    realMask ?? (mask?.fromVectorData && vectorMask ? null : mask);
  return painted && !painted.disabled ? painted : null;
}

const round = (n: number) => Math.round(n * 1e4) / 1e4;

/** An artboard's page on the canvas; null for what is no artboard. */
function pageOf({ artboard, name }: PsdLayer, file: Size): Artboard | null {
  if (!artboard) return null;
  const { left, top, right, bottom } = artboard.rect;
  const x = Math.max(0, left);
  const y = Math.max(0, top);
  const width = Math.min(file.width, right) - x;
  const height = Math.min(file.height, bottom) - y;
  return width > 0 && height > 0
    ? { name: name?.trim() || 'Artboard', x, y, width, height }
    : null;
}

/** Every layer, with its key, the top level first and bottom up. */
function* layersOf(
  layers: PsdLayer[] | undefined,
  prefix = '',
): Generator<[Key, PsdLayer]> {
  for (const [index, layer] of (layers ?? []).entries()) {
    const key = `${prefix}${index}`;
    yield [key, layer];
    if (layer.children) yield* layersOf(layer.children, `${key}/`);
  }
}

/**
 * The pixels to keep as assets before `psdLayers`: each pixel layer's (and
 * text's that can't be set as text), in its `pixelsBox`, and each layer
 * mask in use. Masks spread over the whole file: gray as how much shows,
 * `defaultColor` outside their box.
 */
export function psdPixels(psd: PsdFile): PsdPicture[] {
  const file = { width: psd.width, height: psd.height };
  const held = patternsHeld(psd);
  const used = new Set(
    [...layersOf(psd.children)].flatMap(([, layer]) => patternsOf(layer)),
  );
  const pictures = (psd.patterns ?? []).flatMap((pattern): PsdPicture[] =>
    used.delete(pattern.id) && held.has(pattern.id)
      ? [{ key: patternKey(pattern.id), kind: 'pattern', pattern }]
      : [],
  );
  for (const [key, layer] of layersOf(psd.children)) {
    const mask = pixelMaskOf(layer);
    if (mask?.imageData && hasBox(mask)) {
      pictures.push({ key: `${key}:mask`, kind: 'mask', mask });
    }
    const smart = smartObjectOf(layer, psd.linkedFiles, () => {});
    // Its pixels too: the way back when its file doesn't read.
    if (smart) pictures.push({ key: `${key}:smart`, kind: 'smart', smart });
    const lookup = layer.adjustment as PsdAdjustment | undefined;
    if (
      lookup?.type === 'color lookup' &&
      lookup.lutFormat === 'cube' &&
      lookup.lut3DFileData?.length
    ) {
      pictures.push({
        key: `${key}:lut`,
        kind: 'lut',
        name: lookup.lut3DFileName || lookup.name || 'Color lookup',
        cube: lookup.lut3DFileData,
      });
    }
    if (layer.children || layer.adjustment || !layer.imageData) continue;
    if (isShapeLayer(layer, held) || isFillLayer(layer, held)) continue;
    if (layer.text && 'values' in textOf(layer.text, layer, file)) continue;
    const box = pixelsBox(layer, file);
    if (box) pictures.push({ key, kind: 'layer', layer, box });
  }
  return pictures;
}

/* Pixels */

/** 16- and 32-bit pixels as 8-bit ones; 8-bit ones as they are. */
export function eightBit(pixels: PsdPixels): Uint8ClampedArray {
  const { data } = pixels;
  if (data instanceof Uint8ClampedArray) return data;
  if (data instanceof Uint8Array) return new Uint8ClampedArray(data);
  const out = new Uint8ClampedArray(data.length);
  const scale = data instanceof Uint16Array ? 1 / 257 : 255;
  for (let i = 0; i < data.length; i++) out[i] = data[i] * scale;
  return out;
}

/** Bits a channel the pixels have: 8, or 16 or 32 in deep files. */
export function psdPixelBits(pixels: PsdPixels): 8 | 16 | 32 {
  const { data } = pixels;
  return data instanceof Float32Array
    ? 32
    : data instanceof Uint16Array
      ? 16
      : 8;
}

/**
 * Each channel's samples of the pixels drawn at `at` in a clear picture
 * `size` (clipped to it), at their own precision: 0–1 (16 bits / 65535,
 * 8 bits / 255), 32-bit floats as they are (linear light, past 0–1).
 * `channels` 4 takes RGBA; 1 takes the gray, as a mask's, `background`
 * (0–1) outside the pixels.
 */
function deepIn(
  pixels: PsdPixels,
  at: { x: number; y: number },
  size: Size,
  channels: 1 | 4,
  background = 0,
): Float32Array {
  const { data, width, height } = pixels;
  const scale =
    data instanceof Float32Array
      ? 1
      : data instanceof Uint16Array
        ? 1 / 65535
        : 1 / 255;
  const out = new Float32Array(size.width * size.height * channels);
  if (background) out.fill(background);
  const x0 = Math.max(0, -at.x);
  const x1 = Math.min(width, size.width - at.x);
  for (
    let y = Math.max(0, -at.y);
    y < Math.min(height, size.height - at.y);
    y++
  ) {
    for (let x = x0; x < x1; x++) {
      const from = (y * width + x) * 4;
      const to = ((at.y + y) * size.width + at.x + x) * channels;
      for (let c = 0; c < channels; c++) out[to + c] = data[from + c] * scale;
    }
  }
  return out;
}

/**
 * A deep layer's pixels (16 or 32 bits) in `size`, drawn at `at`, as RGBA
 * floats at their own precision, clear elsewhere: what `eightBit` would
 * round, kept for the 32-bit engine.
 */
export const deepLayerFloats = (
  pixels: PsdPixels,
  at: { x: number; y: number },
  size: Size,
): Float32Array => deepIn(pixels, at, size, 4);

/**
 * A deep layer mask's gray over the whole file `size`, as how much shows,
 * a float a pixel at its own precision; `background` (0–1) outside its box.
 */
export const deepMaskFloats = (
  pixels: PsdPixels,
  at: { x: number; y: number },
  size: Size,
  background: number,
): Float32Array => deepIn(pixels, at, size, 1, background);

/** A layer mask's gray pixels as how much shows: their gray as alpha. */
export function maskAlpha(pixels: PsdPixels): Uint8ClampedArray {
  const gray = eightBit(pixels);
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i += 4) out[i + 3] = gray[i];
  return out;
}

/* Text */

const compact = (name: string) => name.replace(/[\s_-]/g, '').toLowerCase();

/** Device families by their PostScript names: the text layer's own kinds. */
const DEVICE: [RegExp, string][] = [
  [/^(arial|helvetica|helveticaneue|segoeui|verdana|tahoma|sfpro\w*)$/, 'sans'],
  [/^(times\w*|georgia|garamond\w*)$/, 'serif'],
  [/^(courier\w*|consolas|menlo|monaco|sfmono\w*)$/, 'mono'],
  [/^impact$/, 'impact'],
  [/^(comicsans\w*|markerfelt\w*)$/, 'hand'],
];

/** A PostScript style's weight, the longer names first ("ExtraBold" before "Bold"). */
const WEIGHTS: [RegExp, number][] = [
  [/thin|hairline/i, 100],
  [/(extra|ultra)light/i, 200],
  [/light/i, 300],
  [/medium/i, 500],
  [/(semi|demi)bold/i, 600],
  [/(extra|ultra)bold/i, 800],
  [/black|heavy/i, 900],
  [/bold/i, 700],
];

/**
 * The text layer's font, weight and italics for a PostScript font name
 * ("OpenSans-Bold", "Inter-LightItalic", "ArialMT"): a Google family we
 * offer or a device kind; null for other fonts. A Photoshop faux bold is
 * at least Bold.
 */
export function psdFont(
  postscript: string,
  fauxBold = false,
): { font: string; weight: number; italic?: boolean } | null {
  const [family = '', style = ''] = postscript.split('-');
  const name = compact(family.replace(/(PS)?MT$|PS$/, ''));
  const google = GOOGLE_FONTS.find((each) => compact(each.family) === name);
  const device = DEVICE.find(([pattern]) => pattern.test(name))?.[1];
  const font = google ? `g:${google.family}` : device;
  if (!font) return null;
  const weight = WEIGHTS.find(([pattern]) => pattern.test(style))?.[1] ?? 400;
  return {
    font,
    weight: weightFor(fauxBold ? Math.max(weight, 700) : weight),
    ...(/italic|oblique/i.test(style) ? { italic: true } : {}),
  };
}

/** Whether every run of a text has the same font, size and color. */
function oneStyle(text: PsdText): boolean {
  const runs = text.styleRuns ?? [];
  const look = (style: PsdTextStyle) =>
    JSON.stringify([style.font?.name, style.fontSize, style.fillColor]);
  return runs.every((run) => look(run.style) === look(runs[0].style));
}

/**
 * Photoshop's Warp Text as a text layer's warp values: its styles are the
 * text layer's, by the same names. None for no warp; null for a warp it
 * doesn't have (a custom mesh).
 */
function warpFromPsd(warp: PsdText['warp']): FormValues | null {
  if (!warp?.style || warp.style === 'none') return {};
  const style = warp.style.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  if (!(WARP_STYLES as readonly string[]).includes(style)) return null;
  const share = (n: number | undefined) =>
    Math.round(clamp(Number(n) || 0, -100, 100));
  return {
    warp: style,
    warpBend: share(warp.value),
    warpHorizontal: share(warp.perspective),
    warpVertical: share(warp.perspectiveOther),
    warpAxis: warp.rotate === 'vertical' ? 'vertical' : 'horizontal',
  };
}

/** The 1–40 % a text layer's size can be. */
const SIZES = [1, 40];

/**
 * A text layer's values for Photoshop text, without its opacity and
 * blend; else why it goes in as its pixels, in plain words.
 */
function textOf(
  text: PsdText,
  layer: PsdLayer,
  file: Size,
): { values: FormValues } | { reason: string } {
  const style = text.styleRuns?.[0]?.style ?? text.style ?? {};
  const warp = warpFromPsd(text.warp);
  if (!warp || text.textPath || text.orientation === 'vertical') {
    return { reason: 'warped, vertical or path text (as pixels)' };
  }
  if (!oneStyle(text)) return { reason: 'text with mixed styles (as pixels)' };
  const [xx, xy, yx, yy, tx, ty] = text.transform ?? [
    1,
    0,
    0,
    1,
    layer.left ?? 0,
    layer.bottom ?? 0,
  ];
  const across = Math.hypot(xx, xy);
  const down = Math.hypot(yx, yy);
  const skewed = Math.abs(xx * yx + xy * yy) / (across * down) > 0.01;
  const stretched =
    Math.abs(across - down) / down > 0.01 ||
    Math.abs((style.horizontalScale ?? 1) - 1) > 0.01 ||
    Math.abs((style.verticalScale ?? 1) - 1) > 0.01;
  if (skewed || stretched) {
    return { reason: 'stretched, skewed or italic text (as pixels)' };
  }
  const font = psdFont(style.font?.name ?? '', style.fauxBold);
  if (!font) {
    return { reason: 'text in fonts this app doesn’t have (as pixels)' };
  }
  // Faux Italic slants the face as italic does in a font without italics;
  // on a face that is italic already, or a font with italics, it is pixels.
  if (style.fauxItalic) {
    if (font.italic || hasItalics(font.font)) {
      return { reason: 'stretched, skewed or italic text (as pixels)' };
    }
    font.italic = true;
  }
  const color = colorFromPsd(style.fillColor);
  const fontSize = style.fontSize ?? 12;
  const size = fontSize * down;
  const share = (size / Math.min(file.width, file.height)) * 100;
  if (
    !color ||
    style.strokeFlag ||
    style.underline ||
    style.strikethrough ||
    share < SIZES[0] ||
    share > SIZES[1]
  ) {
    return { reason: 'text styles this app doesn’t have (as pixels)' };
  }
  // Photoshop ends paragraphs with a carriage return, and lines within one with \u0003.
  const content = text.text
    .replace(/\r\n?/g, '\n')
    .replaceAll('\u0003', LINE_SEPARATOR)
    .replace(/\n+$/, '');
  const justification = text.paragraphStyle?.justification ?? 'left';
  const anchor = /center/.test(justification)
    ? 'middle'
    : /right/.test(justification)
      ? 'end'
      : 'start';
  const angle = Math.atan2(xy, xx);
  const values = pointTextValues(
    {
      text: content,
      ...font,
      size,
      color,
      anchor,
      x: tx,
      y: ty,
      angle,
      lineHeight:
        style.autoLeading === false && style.leading
          ? style.leading / fontSize
          : (text.paragraphStyle?.autoLeading ?? 1.2),
      opacity: 1,
      letterSpacing: (style.tracking ?? 0) / 10,
    },
    file,
  );
  Object.assign(values, warp);
  const [left, top, right, bottom] = text.boxBounds ?? [];
  if (text.shapeType !== 'box' || right === undefined) return { values };
  // A box text keeps its box: its lines break at its width.
  const placement = turnedPlacement(
    {
      x: left * across,
      y: top * down,
      width: (right - left) * across,
      height: (bottom - top) * down,
    },
    { cx: tx, cy: ty, angle },
    file,
  ).placement;
  return { values: { ...values, placement } };
}

/* Masks */

/**
 * A vector mask's paths in 0–1 of the file. One built of more than an added
 * outline (`withPlainPaths` couldn't work it out): a subtracted one turned
 * the other way (a hole where it is inside the rest), shapes that intersect
 * or exclude left out.
 */
function vectorMaskPath(
  paths: NonNullable<PsdLayer['vectorMask']>['paths'],
  file: Size,
  skip: (phrase: string) => void,
): PathData {
  return paths.flatMap((each, k): PathData => {
    if (
      k > 0 &&
      (each.operation === 'intersect' || each.operation === 'exclude')
    ) {
      skip('vector mask shapes that intersect or exclude');
      return [];
    }
    return pathOfPsd([each], file).map((subpath) =>
      each.operation === 'subtract' ? reverseSubpath(subpath) : subpath,
    );
  });
}

/** A line closed straight from its end to its start, whatever handles those have. */
function closedStraight(line: PathData[number]): PathData[number] {
  if (line.closed) return line;
  const last = line.points.length - 1;
  return {
    closed: true,
    points: line.points.map((point, k) => ({
      ...point,
      in: k === 0 ? null : point.in,
      out: k === last ? null : point.out,
    })),
  };
}

/* Layers */

/** What one import made: new layers' steps and groups, and what didn't come in. */
export type PsdLayers = {
  steps: Step[];
  groups: Record<string, StepGroup>;
  /** The layers made (their group ids), bottom first. */
  layerIds: string[];
  /** What did not come in, in plain words. */
  skipped: string[];
  /** The file's global light, when an effect that came in uses it. */
  light?: GlobalLight;
  /** The file's artboards, as the photo's pages. */
  pages?: Artboard[];
};

const opacityOf = (layer: PsdLayer) =>
  (layer.opacity ?? 1) * (layer.children ? 1 : (layer.fillOpacity ?? 1));

const hasStyles = (effects: PsdLayer['effects']) =>
  !!effects &&
  !effects.disabled &&
  Object.keys(effects).some((key) => key !== 'scale' && key !== 'disabled');

/** A layer's knockout: the file says only whether, taken as Shallow. */
const knockoutFromPsd = (layer: PsdLayer) =>
  layer.knockout ? { styleKnockout: 'shallow' } : {};

const boxPlacement = (box: PsdBox, file: Size): Placement => ({
  x: box.x / file.width,
  y: box.y / file.height,
  width: box.width / file.width,
  height: box.height / file.height,
  rotation: 0,
});

/**
 * A Photoshop file's layers as layers here (see above). `assets` are the
 * ids of the pixels `psdPixels` listed, by key; a layer without its pixels
 * is left out. `name` names layers that have no name.
 */
export function psdLayers(
  psd: PsdFile,
  { name, assets }: { name: string; assets: Record<string, string> },
): PsdLayers {
  const file = { width: psd.width, height: psd.height };
  const light: GlobalLight = {
    angle: psd.imageResources?.globalAngle ?? GLOBAL_LIGHT.angle,
    altitude: psd.imageResources?.globalAltitude ?? GLOBAL_LIGHT.altitude,
  };
  const board = getTool(BOARD_TOOL);
  const textTool = getTool('layer:text');
  const pathTool = getTool('layer:path');
  const said = new Set<string>();
  const skip = (phrase: string) => said.add(phrase);
  const steps: Step[] = [];
  const groups: Record<string, StepGroup> = {};
  const layerIds: string[] = [];
  if (!board || !textTool || !getTool(BITMAP_TOOL)) {
    return { steps, groups, layerIds, skipped: [] };
  }

  const held = patternsHeld(psd);
  /** A pattern of the file as `layer` repeats it, from `corner`; null for one the file doesn't hold. */
  const patternIn: PatternIn = (use, layer, corner) => {
    const tile = held.get(use.id ?? '');
    const image = assets[patternKey(use.id ?? '')];
    if (!tile || !image) return null;
    return { image, ...layOfPattern(use, tile, layer, file, corner) };
  };
  const styleOf = (layer: PsdLayer) =>
    styleFromPsd(layer.effects, file, skip, light, (use) =>
      patternIn(use, layer),
    );

  /** How a layer mixes: its opacity (times `times`) and blend. */
  const mixOf = (layer: PsdLayer, times = 1): FormValues => {
    const blend = blendFromPsd(layer.blendMode);
    if (!blend) skip('blend modes this app doesn’t have (as Normal)');
    return {
      opacity: Math.round(opacityOf(layer) * times * 100),
      blend: blend ?? 'source-over',
    };
  };

  /**
   * What the layers clipped to `layer` are shown in: what it draws, by its
   * id, or, as an adjustment layer draws nothing of its own, where its
   * masks let it work. Null when it did not come in.
   */
  type ClipBase = string | FormValues[] | null;
  const clipBaseOf = (
    layer: PsdLayer,
    masks: FormValues[],
    id: string | null | undefined,
  ): ClipBase => (layer.adjustment ? masks : (id ?? null));

  /** A layer's masks as mask values, in order: clipping, pixels, vector. */
  const masksOf = (
    layer: PsdLayer,
    key: Key,
    clipBy: ClipBase,
  ): FormValues[] => {
    const masks: FormValues[] = [];
    if (layer.clipping) {
      if (Array.isArray(clipBy)) {
        masks.push(...clipBy);
      } else if (clipBy) {
        masks.push({ mask: 'layer', maskLayer: clipBy, maskFeather: 0 });
      } else {
        skip('clipping masks on what did not come in');
      }
    }
    const pixels = assets[`${key}:mask`];
    const painted = pixelMaskOf(layer);
    const {
      userMaskDensity,
      userMaskFeather,
      vectorMaskDensity,
      vectorMaskFeather,
    } = layer.mask ?? {};
    /** A mask with its own Density (0–1) and Feather (pixels). */
    const soft = (mask: FormValues, density = 1, feather = 0): FormValues => ({
      ...mask,
      // Its blur is as wide as Photoshop's: three boxes, `feather` its sigma.
      maskFeather: Math.min(
        100,
        round((200 * feather) / Math.min(file.width, file.height)),
      ),
      ...(density < 1 ? { maskDensity: round(density * 100) } : {}),
    });
    if (pixels) {
      masks.push(
        soft(
          maskValues({ kind: 'pixels', assetId: pixels }),
          userMaskDensity,
          userMaskFeather,
        ),
      );
    } else if (painted && !hasBox(painted) && !painted.defaultColor) {
      // Nothing was painted in it: it hides everything.
      masks.push(
        soft(
          maskValues({
            kind: 'rect',
            rect: { x: 0, y: 0, width: 1, height: 1 },
            feather: 0,
            invert: true,
          }),
          userMaskDensity,
        ),
      );
    }
    const vector = layer.vectorMask;
    // A shape layer's vector mask is its shape.
    if (
      vector &&
      !vector.disable &&
      (!isShapeLayer(layer, held) || isSoftShape(layer, held))
    ) {
      const path = vectorMaskPath(vector.paths, file, skip);
      if (path.length) {
        masks.push(
          soft(
            maskValues({
              kind: 'path',
              path,
              feather: 0,
              invert: !!vector.invert,
            }),
            vectorMaskDensity,
            vectorMaskFeather,
          ),
        );
      }
    }
    return masks;
  };

  /** What one layer that is not a group draws: text or Pixels; null for nothing. */
  const contentOf = (
    layer: PsdLayer,
    key: Key,
    groupId: string,
    mix: FormValues,
  ): Step | null => {
    const shape =
      isShapeLayer(layer, held) && !isSoftShape(layer, held) && layer.vectorMask
        ? vectorMaskPath(layer.vectorMask.paths, file, skip)
        : [];
    if (shape.length && pathTool) {
      const lines = shape.some(({ closed }) => !closed);
      const filled = layer.vectorStroke?.fillEnabled !== false;
      const drawn = !!layer.vectorStroke?.strokeEnabled;
      if (lines && filled && drawn) skip('fills of lines with open ends');
      const placed = placePath(
        // Photoshop fills a line from its end to its start; a path here fills closed.
        lines && filled && !drawn ? shape.map(closedStraight) : shape,
        { width: 1, height: 1 },
      );
      const { x, y, width, height } = placed.placement;
      const box = {
        x: x * file.width,
        y: y * file.height,
        width: width * file.width,
        height: height * file.height,
      };
      return toolStep(
        pathTool,
        {
          ...placed,
          ...shapeValues(layer, file, box, skip, patternIn),
          ...mix,
        },
        [],
        groupId,
      );
    }
    const filled =
      isFillLayer(layer, held) || isSoftShape(layer, held)
        ? fillLayerFromPsd(layer, file, patternIn)
        : null;
    const fillTool = filled && getTool(filled.toolId);
    if (filled && fillTool) {
      return toolStep(fillTool, { ...filled.values, ...mix }, [], groupId);
    }
    if (layer.text) {
      const text = textOf(layer.text, layer, file);
      if ('values' in text) {
        return toolStep(textTool, { ...text.values, ...mix }, [], groupId);
      }
      skip(text.reason);
    } else if (layer.placedLayer) {
      // As pixels: what kept it from coming in is said already.
      smartObjectOf(layer, psd.linkedFiles, skip);
    }
    const assetId = assets[key];
    const box = pixelsBox(layer, file);
    if (!assetId || !box) return null;
    return bitmapStep(
      { assetId, placement: boxPlacement(box, file) },
      groupId,
      mix,
    );
  };

  /** A smart object's picture and where its corners are; null when it comes in as pixels. */
  const smartOf = (layer: PsdLayer, key: Key) => {
    const assetId = assets[`${key}:smart`];
    const placed = layer.placedLayer;
    if (!assetId || !placed || layer.adjustment) return null;
    const placement = smartPlacement(
      placed.nonAffineTransform ?? placed.transform,
      file,
      smartObjectOf(layer, psd.linkedFiles, () => {})?.warp,
    );
    // Its smart filters, as filter layers round it.
    const filters = smartFiltersFromPsd(placed.filter, file) ?? [];
    return placement ? { assetId, placement, filters } : null;
  };

  /** A new board for a layer of the file, in layer `parent` when given. */
  const newBoard = (
    layer: PsdLayer,
    index: number,
    values: FormValues,
    parent?: string,
  ) => {
    const groupId = crypto.randomUUID();
    groups[groupId] = {
      id: groupId,
      name: layer.name?.trim() || `${name} ${index + 1}`,
      enabled: !layer.hidden,
      board: true,
      ...(layer.adjustment ? { adjusts: true } : {}),
      ...(layer.layerColor && layer.layerColor !== 'none'
        ? { mark: layer.layerColor }
        : {}),
      ...(layer.children && layer.opened === false ? { folded: true } : {}),
      ...(parent ? { parent } : {}),
    };
    const own = toolStep(board, values, [], groupId);
    return { groupId, own };
  };

  /**
   * The masks one layer can't take, as layers in layer `parent` with one
   * each, one in the other: their own steps, and the innermost's id, what
   * is masked goes on that.
   */
  const maskedIn = (
    layer: PsdLayer,
    index: number,
    masks: FormValues[],
    parent: string,
  ): { steps: Step[]; within: string } => {
    const made: Step[] = [];
    let within = parent;
    for (const mask of masks) {
      const { groupId, own } = newBoard(
        { name: layer.name },
        index,
        mask,
        within,
      );
      made.push(own);
      within = groupId;
    }
    return { steps: made, within };
  };

  /** A made layer: its group id and its steps, its own first. */
  type Made = { groupId: string; steps: Step[] };

  /** What is behind an artboard's layers: its color, in layer `groupId`. */
  const boardBehind = ({ artboard }: PsdLayer, groupId: string): Step[] => {
    const fill = getTool('layer:fill');
    const color =
      artboard?.backgroundType === 1
        ? '#ffffff'
        : artboard?.backgroundType === 2
          ? '#000000'
          : artboard?.backgroundType === 4 && artboard.color
            ? colorFromPsd(artboard.color)
            : null;
    return fill && color ? [toolStep(fill, { color }, [], groupId)] : [];
  };

  /**
   * A group of the file as a layer (in `parent`), with its opacity,
   * blend, first mask, style and visibility, and its layers on it; null
   * when nothing in it came in.
   */
  const groupLayer = (
    layer: PsdLayer,
    key: Key,
    index: number,
    masks: FormValues[],
    parent?: string,
  ): Made | null => {
    const children = layer.children ?? [];
    const page = pageOf(layer, file);
    // An artboard shows only on its page.
    if (page) {
      masks.push(
        maskValues({
          kind: 'rect',
          rect: {
            x: page.x / file.width,
            y: page.y / file.height,
            width: page.width / file.width,
            height: page.height / file.height,
          },
          feather: 0,
          invert: false,
        }),
      );
    }
    const blend = blendFromPsd(layer.blendMode);
    // Blend modes in a group passing them through reach under it: a layer
    // that passes through. Otherwise the same either way, and kept apart.
    const passThrough =
      layer.blendMode === 'pass through' &&
      [...layersOf(children)].some(
        ([, each]) => (blendFromPsd(each.blendMode) ?? '') !== 'source-over',
      );
    const [mask, ...more] = masks;
    const made = newBoard(
      layer,
      index,
      {
        opacity: Math.round((layer.opacity ?? 1) * 100),
        blend: blend ?? 'source-over',
        ...mask,
        ...styleOf(layer),
        ...blendIfFromPsd(layer.blendingRanges, skip),
        ...knockoutFromPsd(layer),
      },
      parent,
    );
    if (!blend) skip('blend modes this app doesn’t have (as Normal)');
    if (passThrough) {
      groups[made.groupId] = { ...groups[made.groupId], passThrough: true };
    }
    const inner = maskedIn(layer, index, more, made.groupId);
    const board = boardBehind(layer, inner.within);
    const contents = contentsOf(children, `${key}/`, inner.within);
    if (!contents.length && !board.length) {
      for (const { groupId } of [made.own, ...inner.steps]) {
        if (groupId) delete groups[groupId];
      }
      return null;
    }
    return {
      groupId: made.groupId,
      steps: [made.own, ...inner.steps, ...board, ...contents],
    };
  };

  /**
   * A single layer of the file on a layer of its own (in `parent`): how it
   * mixes, its first mask and its style on that layer, a second mask on
   * it. With a style, the layer's fill opacity is that layer's Fill
   * (`styleFill`: it leaves the effects alone). Null when it didn't come in.
   */
  const ownLayer = (
    layer: PsdLayer,
    key: Key,
    index: number,
    masks: FormValues[],
    parent?: string,
  ): Made | null => {
    // A smart object's picture is in its own space: its masks are the layer's.
    const smart = smartOf(layer, key);
    const [outer, ...rest] = masks;
    // What it draws takes one itself; an adjustment has no layer between.
    const inner = smart ? undefined : rest.pop();
    const adjusts = !smart && !!layer.adjustment;
    if (adjusts && rest.length) {
      skip('more masks on one layer than it can keep');
    }
    const style = styleOf(layer);
    // Its Fill is the layer's own when it has effects or knocks out.
    const own = style || layer.knockout;
    const fill = own ? Math.round((layer.fillOpacity ?? 1) * 100) : 100;
    const between = !!smart && (smart.filters.length > 0 || rest.length > 0);
    const made = newBoard(
      layer,
      index,
      {
        ...(own
          ? {
              ...mixOf({ ...layer, fillOpacity: 1 }),
              ...style,
              ...(fill < 100 ? { styleFill: fill } : {}),
            }
          : mixOf(layer)),
        ...blendIfFromPsd(layer.blendingRanges, skip),
        ...knockoutFromPsd(layer),
        ...outer,
        // With smart filters (or more masks) the placed picture is a layer
        // in it, the filters over it: they apply to it as it is placed.
        ...(smart && !between ? { placement: smart.placement } : {}),
      },
      parent,
    );
    const { steps: boards, within } = maskedIn(
      layer,
      index,
      adjusts ? [] : rest,
      made.groupId,
    );
    const placed =
      smart &&
      between &&
      newBoard(
        { ...layer, hidden: false },
        index,
        { placement: smart.placement },
        within,
      );
    const content = smart
      ? [
          ...(placed ? [placed.own] : []),
          bitmapStep(
            { assetId: smart.assetId, placement: FULL_PLACEMENT },
            placed ? placed.groupId : within,
          ),
          ...smart.filters.map(({ toolId, values, enabled }) => {
            const tool = getTool(toolId);
            return tool
              ? { ...toolStep(tool, values, [], within), enabled }
              : null;
          }),
        ].filter((step): step is Step => !!step)
      : layer.adjustment
        ? adjustmentsOf(
            layer.adjustment as PsdAdjustment,
            made.groupId,
            inner,
            assets[`${key}:lut`],
          )
        : [contentOf(layer, key, within, inner ?? {})].filter(
            (step): step is Step => !!step,
          );
    if (!content.length) {
      for (const { groupId } of [made.own, ...boards]) {
        if (groupId) delete groups[groupId];
      }
      return null;
    }
    return { groupId: made.groupId, steps: [made.own, ...boards, ...content] };
  };

  /** An adjustment layer's adjustments on its layer (`groupId`), each with its second mask. */
  const adjustmentsOf = (
    adjustment: PsdAdjustment,
    groupId: string,
    mask: FormValues | undefined,
    lut: string | undefined,
  ): Step[] =>
    (adjustmentFromPsd(adjustment, skip, lut) ?? []).flatMap(
      ({ toolId, values }) => {
        const tool = getTool(toolId);
        return tool
          ? [toolStep(tool, { ...values, ...mask }, [], groupId)]
          : [];
      },
    );

  /**
   * The layers of a group on its board (`groupId`), bottom first: groups
   * in it as layers in it, layers with a style as layers of their own in
   * it, the rest right on it.
   */
  const contentsOf = (
    layers: PsdLayer[],
    prefix: Key,
    groupId: string,
  ): Step[] => {
    const made: Step[] = [];
    // The id the next clipped layer clips by: null when its base did not come in.
    let base: ClipBase = null;
    for (const [index, layer] of layers.entries()) {
      const key = `${prefix}${index}`;
      const masks = masksOf(layer, key, base);
      if (
        layer.children ||
        layer.adjustment ||
        masks.length > 1 ||
        hasStyles(layer.effects) ||
        layer.knockout ||
        blendIfFromPsd(layer.blendingRanges, () => {}) ||
        smartOf(layer, key)
      ) {
        const inner = layer.children
          ? groupLayer(layer, key, index, masks, groupId)
          : ownLayer(layer, key, index, masks, groupId);
        if (!layer.clipping) base = clipBaseOf(layer, masks, inner?.groupId);
        if (inner) made.push(...inner.steps);
        continue;
      }
      const [mask] = masks;
      const step = contentOf(layer, key, groupId, { ...mixOf(layer), ...mask });
      if (!layer.clipping) base = step?.id ?? null;
      if (step) made.push({ ...step, enabled: !layer.hidden });
    }
    return made;
  };

  let base: ClipBase = null;
  for (const [index, layer] of (psd.children ?? []).entries()) {
    const key = `${index}`;
    const masks = masksOf(layer, key, base);
    const made = layer.children
      ? groupLayer(layer, key, index, masks)
      : ownLayer(layer, key, index, masks);
    if (!layer.clipping) base = clipBaseOf(layer, masks, made?.groupId);
    if (!made) continue;
    steps.push(...made.steps);
    layerIds.push(made.groupId);
  }
  const pages = (psd.children ?? []).flatMap(
    (layer) => pageOf(layer, file) ?? [],
  );
  const lit = steps.some((step) => usesGlobalLight(step));
  return {
    steps,
    groups,
    layerIds,
    skipped: [...said],
    ...(lit ? { light } : {}),
    ...(pages.length ? { pages } : {}),
  };
}

/**
 * The layers `psdLayers` made, put on the photo on top of its layers: one
 * undo. The result is the layers' ids and every step's. Null when none
 * came in.
 */
export function importPsdLayers(
  photo: PhotoDocument,
  layers: PsdLayers,
  name: string,
): Edit<{ layerIds: string[]; stepIds: string[] }> | null {
  if (!layers.layerIds.length) return null;
  const steps = [...photo.steps, ...layers.steps];
  return {
    label: `Import ${name}`,
    steps:
      setArtboards({ ...photo, steps }, layers.pages ?? [])?.steps ?? steps,
    groups: { ...photo.groups, ...layers.groups },
    selection: {
      kind: 'group',
      groupId: layers.layerIds[layers.layerIds.length - 1],
    },
    // The file's light, which its effects using it share with the photo's.
    ...(layers.light
      ? { layout: { ...photo.layout, light: layers.light } }
      : {}),
    result: {
      layerIds: layers.layerIds,
      stepIds: layers.steps
        .filter((step) => step.toolId !== BOARD_TOOL)
        .map((step) => step.id),
    },
  };
}
