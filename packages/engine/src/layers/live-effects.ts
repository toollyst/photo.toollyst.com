import { activeEffects, applyVectorEffects } from '../core/path/vector-effects';
import { mapPath, type PathData, pathInto } from '../core/path/vector-path';
import {
  type Envelope,
  envelopeMap,
  envelopePath,
  meshCorners,
} from '../core/place/envelope';
import { identityWarp } from '../core/place/placement';
import { WARP_STYLES, type WarpStyle } from '../core/place/warp-styles';
import type { Size, Stroke, WarpMesh } from '../core/types';
import { pinsOf } from '../filters/puppet';
import { prop } from '../schema';
import { strokeOutlines } from './stroke';
import { WARP_LABELS } from './text/spec';

/*
 * What shapes and paths share to be bent and changed live, as
 * Illustrator's Effect menu and Envelope Distort: a list of effects
 * (`core/path/vector-effects.ts`) and an envelope (a warp style or a mesh,
 * `core/place/envelope.ts`, named as text's warp so one set of values bends
 * both). Defined once (`effectsProp`, `envelopeProps`) and applied once
 * (`liveOutline`), where a shape's or path's outline is drawn: the canvas,
 * SVG, PDF and Outline stroke all take it from there. None by default, so
 * old documents draw as they did.
 */

type Values = Record<string, unknown>;

export { effectsProp } from './effects-prop';

const enveloped = (values: Values) =>
  values.warp !== 'none' &&
  values.warp !== 'mesh' &&
  values.warp !== 'perspective' &&
  values.warp !== 'object' &&
  values.warp !== 'puppet';

const pinned = (values: Values) => values.warp === 'puppet';

/** The envelope's props: a style (as text bends) or a mesh. */
export const envelopeProps = () => ({
  warp: prop.select({
    label: 'Warp',
    hint: 'Bends it as a whole, as Illustrator’s Envelope Distort does, with a style or a mesh. It stays vector artwork you can edit.',
    default: 'none',
    options: [
      { value: 'none', label: 'None' },
      ...WARP_STYLES.map((value) => ({ value, label: WARP_LABELS[value] })),
      { value: 'mesh', label: 'Mesh' },
      { value: 'perspective', label: 'Perspective' },
      { value: 'object', label: 'Top object' },
      { value: 'puppet', label: 'Puppet warp' },
    ],
  }),
  warpAxis: prop.select({
    label: 'Warp axis',
    default: 'horizontal',
    options: [
      { value: 'horizontal', label: 'Horizontal' },
      { value: 'vertical', label: 'Vertical' },
    ],
    visible: enveloped,
  }),
  warpBend: prop.number({
    label: 'Bend',
    default: 50,
    min: -100,
    max: 100,
    unit: '%',
    slider: true,
    visible: enveloped,
  }),
  warpHorizontal: prop.number({
    label: 'Horizontal distortion',
    hint: 'Above zero the right side grows, below zero the left.',
    default: 0,
    min: -100,
    max: 100,
    unit: '%',
    slider: true,
    visible: enveloped,
  }),
  warpVertical: prop.number({
    label: 'Vertical distortion',
    hint: 'Above zero the bottom grows, below zero the top.',
    default: 0,
    min: -100,
    max: 100,
    unit: '%',
    slider: true,
    visible: enveloped,
  }),
  warpMesh: prop.mesh({
    label: 'Envelope mesh',
    hint: 'Its points, in 0–1 of the box: move them to bend what is in it. In perspective, its four corners.',
    default: identityWarp(3, 3),
    visible: (values) =>
      values.warp === 'mesh' || values.warp === 'perspective',
  }),
  warpPins: prop.strokes({
    label: 'Pins',
    hint: 'Puppet Warp’s pins, in 0–1 of the box: each where it was put and where it is now; a pin with one point holds its place.',
    default: [],
    inBox: true,
    visible: pinned,
  }),
  warpPuppet: prop.select({
    label: 'Mode',
    hint: 'Rigid keeps every part’s shape and only turns it. Normal also lets parts grow and shrink. Distort lets them stretch and shear too.',
    default: 'rigid',
    options: [
      { value: 'rigid', label: 'Rigid' },
      { value: 'normal', label: 'Normal' },
      { value: 'distort', label: 'Distort' },
    ],
    visible: pinned,
  }),
  warpAppearance: prop.boolean({
    label: 'Distort appearance',
    hint: 'The envelope bends the outline’s stroke too, its width with it, as Illustrator’s Distort Appearance.',
    default: false,
    visible: (values) => values.warp !== 'none',
  }),
  warpShape: prop.path({
    label: 'Envelope shape',
    hint: 'The outline it is bent into (Make with Top Object), in 0–1 of the envelope’s box.',
    default: [],
    visible: (values) => values.warp === 'object',
  }),
  warpWithin: prop.mesh({
    label: 'Place in the envelope',
    hint: 'Where its box’s corners sit in the envelope’s box, when several bend in one envelope.',
    default: identityWarp(2, 2),
    visible: () => false,
  }),
});

/** The envelope a layer's values ask for; null for none. */
export function envelopeOf(values: Values): Envelope | null {
  const style = values.warp;
  if (style === 'mesh') {
    return values.warpMesh ? { mesh: values.warpMesh as WarpMesh } : null;
  }
  if (style === 'object') {
    const outline = values.warpShape as PathData | undefined;
    return outline?.length
      ? { outline, within: values.warpWithin as WarpMesh | undefined }
      : null;
  }
  if (style === 'puppet') {
    const pins = pinsOf((values.warpPins as Stroke[] | undefined) ?? []);
    if (!pins.length) return null;
    const mode = values.warpPuppet;
    return {
      pins,
      mode: mode === 'normal' || mode === 'distort' ? mode : 'rigid',
    };
  }
  if (style === 'perspective') {
    const corners = values.warpMesh
      ? meshCorners(values.warpMesh as WarpMesh)
      : null;
    return corners ? { corners } : null;
  }
  if (!WARP_STYLES.includes(style as WarpStyle)) return null;
  return {
    style: style as WarpStyle,
    bend: Number(values.warpBend ?? 0),
    horizontal: Number(values.warpHorizontal ?? 0),
    vertical: Number(values.warpVertical ?? 0),
    axis: values.warpAxis === 'vertical' ? 'vertical' : 'horizontal',
  };
}

/** Whether a layer's values change its outline live: an effect, or an envelope that bends. */
export function hasLiveEffects(values: Values): boolean {
  if (activeEffects(values.effects).length) return true;
  const envelope = envelopeOf(values);
  return !!envelope && envelopeMap(envelope, 1) !== null;
}

/**
 * An outline (pixels around the middle of its box, `box` big, on a picture
 * whose shorter side is `short` pixels) through the layer's effects and
 * then its envelope: the pieces it draws, each filled and outlined on its
 * own. Null when nothing changes it.
 */
export function liveOutline(
  values: Values,
  path: PathData,
  box: Size,
  short: number,
): PathData[] | null {
  const effects = activeEffects(values.effects);
  const bent = liveBend(values, path, box, short);
  if (bent) return bent.pieces.map(bent.bend);
  return effects.length ? effectPieces(values, path, short) : null;
}

/**
 * An outline (pixels) through the layer's effects alone, its pieces as one
 * path: for text, whose own warp is its envelope. Null with no effects.
 */
export function effectOutline(
  values: Values,
  path: PathData,
  short: number,
): PathData | null {
  if (!activeEffects(values.effects).length) return null;
  return effectPieces(values, path, short).flat();
}

/** An outline through the layer's effects (pixels), as pieces. */
function effectPieces(values: Values, path: PathData, short: number) {
  const effects = activeEffects(values.effects);
  if (!effects.length || !(short > 0)) return [path];
  // In units of 1% of the shorter side, the effects' own.
  const unit = short / 100;
  const fillRule = values.fillRule === 'evenodd' ? 'evenodd' : 'nonzero';
  return applyVectorEffects(
    mapPath(path, ({ x, y }) => ({ x: x / unit, y: y / unit })),
    effects,
    fillRule,
  ).map((piece) =>
    mapPath(piece, ({ x, y }) => ({ x: x * unit, y: y * unit })),
  );
}

/**
 * The outline through the layer's effects, not yet bent, and the envelope
 * that bends it (pixels around the box's middle): for drawing what is
 * made of the outline (its stroke, with Distort Appearance) before it is
 * bent. Null when no envelope bends it.
 */
export function liveBend(
  values: Values,
  path: PathData,
  box: Size,
  short: number,
): { pieces: PathData[]; bend: (piece: PathData) => PathData } | null {
  const envelope = envelopeOf(values);
  const map = envelope
    ? envelopeMap(envelope, (box.width || 1) / (box.height || 1))
    : null;
  if (!map) return null;
  return {
    pieces: effectPieces(values, path, short),
    bend: (piece) => envelopePath(piece, map, box),
  };
}

/**
 * A layer's outline (0–1 units of its box, the box `box` pixels big on a
 * picture `image` big) through its effects and envelope, in the same
 * units: what Expand Appearance keeps. Null when nothing changes it.
 */
export function liveBoxOutline(
  values: Values,
  path: PathData,
  box: Size,
  image: Size,
): PathData[] | null {
  const w = box.width || 1;
  const h = box.height || 1;
  const pieces = liveOutline(
    values,
    mapPath(path, ({ x, y }) => ({ x: (x - 0.5) * w, y: (y - 0.5) * h })),
    { width: w, height: h },
    Math.min(image.width, image.height),
  );
  return pieces
    ? pieces.map((piece) =>
        pathInto(piece, { x: -w / 2, y: -h / 2, width: w, height: h }),
      )
    : null;
}

/**
 * With Distort Appearance, a layer's stroke (and arrowheads) outlined on
 * its outline as it was and bent with it, in 0–1 units of its box (as
 * `liveBoxOutline` gives the outline): what Expand Appearance fills with
 * the stroke's color. Null when it has no stroke or nothing bends it so.
 */
export function bentStrokeBoxOutline(
  values: Values,
  path: PathData,
  box: Size,
  image: Size,
  corners = true,
): PathData[] | null {
  const short = Math.min(image.width, image.height);
  const width = (Number(values.strokeWidth) / 100) * short;
  if (!values.warpAppearance || !(width > 0)) return null;
  const w = box.width || 1;
  const h = box.height || 1;
  const bent = liveBend(
    values,
    mapPath(path, ({ x, y }) => ({ x: (x - 0.5) * w, y: (y - 0.5) * h })),
    { width: w, height: h },
    short,
  );
  if (!bent) return null;
  const into = { x: -w / 2, y: -h / 2, width: w, height: h };
  return bent.pieces.flatMap((piece) => {
    const { strokes, arrows } = strokeOutlines(values, piece, {
      width,
      short,
      corners,
    });
    return [...strokes, ...(arrows.length ? [arrows] : [])].map((each) =>
      pathInto(bent.bend(each), into),
    );
  });
}
