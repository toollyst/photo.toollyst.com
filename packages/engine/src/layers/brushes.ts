import {
  BRISTLE_SHAPES,
  type BristleShape,
  bristleLines,
} from '../core/brush/bristle';
import {
  normalizePenSamples,
  PEN_INPUTS,
  type PenInput,
  penReading,
} from '../core/brush/pen-data';
import { rgbOfHex } from '../core/color/color-space';
import { COLUMN_GRAPHS, designsOf } from '../core/graph/graph-design';
import type { Fill } from '../core/paint/paint-geometry';
import {
  patternArtId,
  patternPictureId,
  pictureArt,
} from '../core/paint/pattern-tiling';
import {
  type AlongMap,
  ART_BRUSHES,
  type ArtFit,
  artMaps,
  BRUSH_COLORIZE,
  type BrushColorize,
  calligraphicStroke,
  colorizeRgb,
  isAutoCorner,
  PATH_BRUSHES,
  type PathBrush,
  type PatternTile,
  type PlacedTile,
  patternTiles,
  scatterCopies,
} from '../core/path/path-brushes';
import {
  bendPath,
  mapPath,
  type PathData,
  tracePath,
} from '../core/path/vector-path';
import type { Rect } from '../core/types';
import { prop } from '../schema';
import type { BrushPainting, VectorMark, VectorStroke } from './vector';

const PEN_LABELS: Record<PenInput, string> = {
  random: 'Random',
  pressure: 'Pressure',
  tilt: 'Tilt',
  bearing: 'Bearing',
  rotation: 'Rotation',
};

/*
 * Illustrator's brushes as a setting of a shape's or a path's outline
 * (Window › Brushes): calligraphic, scatter, art, pattern and bristle.
 * Defined once (`brushProps`) and drawn once (`brushMarks`), where the
 * outline is drawn: the canvas, SVG, PDF, Outline stroke and Expand
 * Appearance all take it from there. The outline's width is the brush's
 * size. Scatter, art and pattern brushes draw another layer (`brushArt`
 * and the pattern's tiles, by id), as an instance does: change that layer
 * and every path brushed with it changes. What stays vector: the
 * calligraphic nib (a filled outline), and the other three when the layer
 * they draw is shapes and paths (`BrushArt.marks`), their points bent
 * along the path; artwork of anything else (text, pictures, effects) is a
 * picture bent through a mesh, and the bristle brush is paint: a layer
 * with either is a picture in a vector file (`brushIsVector`). None by
 * default, so old documents draw as they did.
 */

type Values = Record<string, unknown>;
type When = (values: Values) => boolean;

/** One outline of a brush's artwork, in pixels of the picture, painted. */
export type ArtMark = {
  path: PathData;
  fill: Fill;
  fillRule: 'nonzero' | 'evenodd';
  stroke?: VectorStroke;
  /** 0–1. */
  opacity: number;
};

/**
 * A layer a brush draws, where it is drawn (`bounds`, pixels of the
 * picture): its outlines (`marks`) when it is shapes and paths, else what
 * it draws as a picture cut to `bounds` (the worker's only).
 */
export type BrushArt = {
  bounds: Rect;
  marks?: ArtMark[];
  picture?: CanvasImageSource & { width: number; height: number };
};

/** The layer by that id as a brush draws it; null when there is none. */
export type BrushArtLookup = (id: string) => BrushArt | null;

/**
 * Where a drawing layer's artwork comes from (`brushArtOf`): the layers its
 * brushes draw, by id, and a pattern fill's picture, by asset id; nothing is
 * found for what is left out.
 */
export type ArtSources = {
  art?: (id: string) => Promise<BrushArt | null>;
  picture?: (assetId: string) => Promise<ImageBitmap | null>;
};

const BRUSH_LABELS: Record<PathBrush, string> = {
  none: 'None',
  calligraphic: 'Calligraphic',
  scatter: 'Scatter',
  art: 'Art',
  pattern: 'Pattern',
  bristle: 'Bristle',
};

const SHAPE_LABELS: Record<BristleShape, string> = {
  'round-point': 'Round point',
  'flat-point': 'Flat point',
  'round-blunt': 'Round blunt',
  'flat-blunt': 'Flat blunt',
  'round-curve': 'Round curve',
  'flat-curve': 'Flat curve',
  'round-angle': 'Round angle',
  'flat-angle': 'Flat angle',
  'flat-fan': 'Flat fan',
};

const COLORIZE_LABELS: Record<BrushColorize, string> = {
  none: 'None',
  tints: 'Tints',
  'tints-shades': 'Tints and shades',
  'hue-shift': 'Hue shift',
};

/** The tiles of a pattern brush, by the prop that names each. */
const TILE_KEYS: Record<PatternTile, string> = {
  side: 'brushArt',
  outer: 'brushOuterCorner',
  inner: 'brushInnerCorner',
  start: 'brushStartTile',
  end: 'brushEndTile',
};

/** The brush a layer's values ask for. */
export const brushOf = (values: Values): PathBrush =>
  PATH_BRUSHES.includes(values.brushType as PathBrush)
    ? (values.brushType as PathBrush)
    : 'none';

/**
 * The brush's props, shown when `stroked`. Every name starts with
 * `brush`, so one topic says them all.
 */
export function brushProps(stroked: When) {
  const is =
    (...brushes: PathBrush[]): When =>
    (values) =>
      stroked(values) && brushes.includes(brushOf(values));
  const percent = (
    label: string,
    value: number,
    min: number,
    max: number,
    visible: When,
    hint?: string,
  ) =>
    prop.number({
      label,
      ...(hint ? { hint } : {}),
      default: value,
      min,
      max,
      unit: '%',
      slider: true,
      visible,
    });
  const degrees = (
    label: string,
    value: number,
    min: number,
    visible: When,
    hint?: string,
  ) =>
    prop.number({
      label,
      ...(hint ? { hint } : {}),
      default: value,
      min,
      max: 180,
      unit: '°',
      slider: true,
      visible,
    });
  // A layer's id is not typed by hand: the screen that picks the artwork
  // comes with the brushes' screen (an instance's original is the same).
  const hidden = () => false;
  const tile = (label: string, corner = false) =>
    prop.text({
      label,
      hint: corner
        ? 'The stepId or layer id of a layer drawn as this tile, or one made of the side tile: auto-centered, auto-between, auto-sliced, auto-overlap; empty for none.'
        : 'The stepId or layer id of a layer drawn as this tile; empty for none.',
      default: '',
      maxLength: 64,
      visible: hidden,
    });
  const art = is(...ART_BRUSHES);
  const bent = is('art', 'pattern');
  const vary =
    'How far it strays either way along the line, at random (the seed picks how).';
  const penInput = (
    label: string,
    visible: (values: Record<string, unknown>) => boolean,
  ) =>
    prop.select({
      label,
      hint: 'At random, or as the pen said when the line was drawn: lightly or hard, upright or lying, which way it leaned, its barrel turned.',
      default: 'random',
      options: PEN_INPUTS.map((value) => ({ value, label: PEN_LABELS[value] })),
      visible,
    });
  return {
    brushType: prop.select({
      label: 'Brush',
      hint: 'Draws the outline with a brush, as Illustrator’s brushes do: an oval nib, copies of a layer scattered along it, a layer bent along it, a layer’s tiles repeated along it, or bristles. The outline’s width is the brush’s size.',
      default: 'none',
      options: PATH_BRUSHES.map((value) => ({
        value,
        label: BRUSH_LABELS[value],
      })),
      visible: stroked,
    }),
    brushAngle: degrees(
      'Brush angle',
      45,
      -180,
      is('calligraphic'),
      'The nib’s angle, counterclockwise from across.',
    ),
    brushRoundness: percent(
      'Roundness',
      35,
      1,
      100,
      is('calligraphic'),
      'The nib’s short side as a share of its long side.',
    ),
    brushAngleVary: degrees('Angle variation', 0, 0, is('calligraphic'), vary),
    brushRoundnessVary: percent(
      'Roundness variation',
      0,
      0,
      100,
      is('calligraphic'),
      vary,
    ),
    brushSizeVary: percent(
      'Size variation',
      0,
      0,
      100,
      is('calligraphic', 'scatter'),
      vary,
    ),
    brushAngleBy: penInput('Angle varies by', is('calligraphic')),
    brushRoundnessBy: penInput('Roundness varies by', is('calligraphic')),
    brushSizeBy: penInput('Size varies by', is('calligraphic')),
    brushPen: prop.pen({
      label: 'Pen',
      hint: 'What the pen said as the line was drawn: pressure, tilt, bearing and rotation along it.',
      default: [],
      visible: hidden,
    }),
    brushArt: prop.text({
      label: 'Brush artwork',
      hint: 'The stepId or layer id of the layer the brush draws (a pattern’s side tile). Change that layer and every outline brushed with it changes.',
      default: '',
      maxLength: 64,
      visible: hidden,
    }),
    brushSize: percent(
      'Artwork size',
      100,
      1,
      1000,
      art,
      'How tall the artwork lands, as a share of the outline’s width.',
    ),
    brushSpacing: percent(
      'Spacing',
      100,
      5,
      1000,
      is('scatter'),
      'From one copy to the next, as a share of their size.',
    ),
    brushSpacingVary: percent(
      'Spacing variation',
      0,
      0,
      1000,
      is('scatter'),
      vary,
    ),
    brushScatter: percent(
      'Scatter',
      0,
      -1000,
      1000,
      is('scatter'),
      'How far off the line the copies go, across it, as a share of their size.',
    ),
    brushScatterVary: percent(
      'Scatter variation',
      0,
      0,
      1000,
      is('scatter'),
      vary,
    ),
    brushRotation: degrees(
      'Rotation',
      0,
      -180,
      is('scatter'),
      'Each copy’s turn, counterclockwise.',
    ),
    brushRotationVary: degrees('Rotation variation', 0, 0, is('scatter'), vary),
    brushRotateTo: prop.select({
      label: 'Rotation relative to',
      default: 'page',
      options: [
        { value: 'page', label: 'Page' },
        { value: 'path', label: 'Path' },
      ],
      visible: is('scatter'),
    }),
    brushFit: prop.select({
      label: 'Artwork length',
      default: 'stretch',
      options: [
        { value: 'stretch', label: 'Stretch to fit' },
        { value: 'proportional', label: 'Keep proportions' },
        { value: 'guides', label: 'Stretch between guides' },
      ],
      visible: is('art'),
    }),
    brushGuideStart: percent(
      'Start guide',
      25,
      0,
      100,
      (values) => is('art')(values) && values.brushFit === 'guides',
      'Between the guides the artwork stretches; before the start guide and after the end guide it keeps its shape. As a share of its width.',
    ),
    brushGuideEnd: percent(
      'End guide',
      75,
      0,
      100,
      (values) => is('art')(values) && values.brushFit === 'guides',
    ),
    brushTileFit: prop.select({
      label: 'Tile fit',
      default: 'stretch',
      options: [
        { value: 'stretch', label: 'Stretch to fit' },
        { value: 'space', label: 'Add space to fit' },
      ],
      visible: is('pattern'),
    }),
    brushTileSpacing: percent(
      'Tile spacing',
      0,
      0,
      1000,
      is('pattern'),
      'Room between side tiles, as a share of a tile’s length.',
    ),
    brushOuterCorner: tile('Outer corner tile', true),
    brushInnerCorner: tile('Inner corner tile', true),
    brushStartTile: tile('Start tile'),
    brushEndTile: tile('End tile'),
    brushFlipAlong: prop.boolean({
      label: 'Flip along',
      default: false,
      visible: bent,
    }),
    brushFlipAcross: prop.boolean({
      label: 'Flip across',
      default: false,
      visible: bent,
    }),
    brushOverlap: prop.select({
      label: 'Corners and folds',
      hint: 'Eases the artwork around corners and tight bends, so it does not fold over itself.',
      default: 'allow',
      options: [
        { value: 'allow', label: 'Leave as they are' },
        { value: 'adjust', label: 'Adjust to prevent overlaps' },
      ],
      visible: bent,
    }),
    brushColorize: prop.select({
      label: 'Colorization',
      hint: 'Recolors the artwork from the outline’s color: Tints makes black the outline’s color, Tints and shades keeps black and white, Hue shift turns every hue as far as the artwork’s main color turns to it.',
      default: 'none',
      options: BRUSH_COLORIZE.map((value) => ({
        value,
        label: COLORIZE_LABELS[value],
      })),
      visible: art,
    }),
    brushShape: prop.select({
      label: 'Bristle shape',
      default: 'round-point',
      options: BRISTLE_SHAPES.map((value) => ({
        value,
        label: SHAPE_LABELS[value],
      })),
      visible: is('bristle'),
    }),
    brushBristleLength: percent('Bristle length', 100, 25, 300, is('bristle')),
    brushDensity: percent('Bristle density', 50, 1, 100, is('bristle')),
    brushThickness: percent('Bristle thickness', 50, 1, 100, is('bristle')),
    brushPaint: percent('Paint opacity', 75, 1, 100, is('bristle')),
    brushStiffness: percent(
      'Stiffness',
      50,
      1,
      100,
      is('bristle'),
      'Soft bristles wobble and splay; stiff ones keep to the line.',
    ),
    brushSeed: prop.number({
      label: 'Seed',
      hint: 'Another number draws other random variations.',
      default: 1,
      min: 0,
      max: 9999,
      step: 1,
      visible: is('calligraphic', 'scatter', 'bristle'),
    }),
  };
}

/** The names of a brush's props, every one starting with `brush`. */
export const BRUSH_KEYS: readonly string[] = Object.keys(
  brushProps(() => true),
);

/** The ids of the layers a layer's brush draws: its artwork and tiles. */
export function brushArtIds(values: Values): string[] {
  const brush = brushOf(values);
  if (!ART_BRUSHES.includes(brush)) return [];
  const keys =
    brush === 'pattern' ? Object.values(TILE_KEYS) : [TILE_KEYS.side];
  const ids = keys
    .map((key) => values[key])
    .filter(
      (id): id is string =>
        typeof id === 'string' && id.length > 0 && !isAutoCorner(id),
    );
  return [...new Set(ids)];
}

/**
 * The other layers a layer draws as artwork: its brush's, and its fill's
 * pattern of artwork.
 */
export function artIds(values: Values): string[] {
  const ids = brushArtIds(values);
  for (const id of [
    patternArtId(values),
    ...threeDArtIds(values),
    ...graphArtIds(values),
  ]) {
    if (id && !ids.includes(id)) ids.push(id);
  }
  return ids;
}

/** The layers a graph's columns are made of. */
export const graphArtIds = ({ graph, design }: Values): string[] =>
  COLUMN_GRAPHS.includes(String(graph))
    ? [...new Set(designsOf(design).filter((id) => id))]
    : [];

/** Every layer mapped on a 3D object: its front's, and its side's. */
export const threeDArtIds = (values: Values): string[] =>
  [threeDArtId(values), threeDSideArtId(values)].filter((id) => id !== null);

/** The layer mapped on a side of an extrusion; null for none. */
export function threeDSideArtId(values: Values): string | null {
  const id = values.threeDSideArt;
  return values.threeD === 'extrude' && typeof id === 'string' && id
    ? id
    : null;
}

/** The layer a 3D front has mapped on it (Map Art); null for none. */
export function threeDArtId(values: Values): string | null {
  const id = values.threeDArt;
  return values.threeD &&
    values.threeD !== 'none' &&
    typeof id === 'string' &&
    id
    ? id
    : null;
}

/**
 * The layers a layer draws as artwork (`artIds`), found once each (`find`,
 * by id), and its fill's pattern picture (`picture`, by asset id): what
 * drawing it takes.
 */
export async function brushArtOf(
  values: Values,
  find: (id: string) => Promise<BrushArt | null>,
  picture?: (assetId: string) => Promise<ImageBitmap | null>,
): Promise<BrushArtLookup> {
  const found = new Map<string, BrushArt | null>();
  for (const id of artIds(values)) found.set(id, await find(id));
  // A fill's pattern of a picture: the picture whole, its own size.
  const asset = patternPictureId(values);
  if (asset && picture) {
    const pixels = await picture(asset);
    found.set(
      pictureArt(asset),
      pixels
        ? {
            bounds: { x: 0, y: 0, width: pixels.width, height: pixels.height },
            picture: pixels,
          }
        : null,
    );
  }
  return (id) => found.get(id) ?? null;
}

/**
 * Whether a layer's brush can be written as vectors: none, a nib, or
 * artwork whose every layer is vectors (`isVector`, by id). A bristle
 * brush is paint.
 */
export function brushIsVector(
  values: Values,
  isVector: (id: string) => boolean,
): boolean {
  if (!threeDArtIds(values).every(isVector)) return false;
  const brush = brushOf(values);
  if (brush === 'bristle') return false;
  return brushArtIds(values).every(isVector);
}

/** A color a brush paints: a gradient's middle (a brush's artwork paints flat). */
function flatColor(fill: Fill): string | null {
  if (fill.type === 'none') return null;
  if (fill.type === 'color' || fill.type === 'pattern') return fill.color;
  if (fill.type === 'freeform') return fill.points[0]?.color ?? null;
  const middle = [...fill.stops].sort(
    (a, b) => Math.abs(a.at - 0.5) - Math.abs(b.at - 0.5),
  )[0];
  return middle?.color ?? null;
}

const hexOf = (rgb: readonly number[]) =>
  `#${rgb
    .map((c) =>
      Math.round(Math.min(255, Math.max(0, c)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;

/** How a brush recolors its artwork's colors, from the outline's color. */
function recolorer(values: Values, art: BrushArt) {
  const how = (
    BRUSH_COLORIZE.includes(values.brushColorize as BrushColorize)
      ? values.brushColorize
      : 'none'
  ) as BrushColorize;
  const stroke = rgbOfHex(String(values.stroke ?? '#000000'));
  const keyColor =
    art.marks
      ?.map((mark) => flatColor(mark.fill))
      .find((color) => color && color !== 'transparent') ?? '#000000';
  const key = rgbOfHex(keyColor);
  return (color: string) =>
    how === 'none' || !color.startsWith('#')
      ? color
      : hexOf(colorizeRgb(rgbOfHex(color), how, stroke, key));
}

/** Where each placed artwork lands, its points in its own pixels. */
function placedArt(
  art: BrushArt,
  map: AlongMap,
  rigid: boolean,
): (path: PathData) => PathData {
  const { x, y, width, height } = art.bounds;
  const w = width || 1;
  const h = height || 1;
  const to = (point: { x: number; y: number }) =>
    map((point.x - x) / w, (point.y - y) / h - 0.5);
  if (rigid) return (path) => mapPath(path, to);
  // About how long it lands, so its pieces land a few pixels long.
  let landed = 0;
  let last = map(0, 0);
  for (let i = 1; i <= 16; i++) {
    const next = map(i / 16, 0);
    landed += Math.hypot(next.x - last.x, next.y - last.y);
    last = next;
  }
  const step = Math.max(w / 256, (w * 4) / Math.max(4, landed));
  return (path) => bendPath(path, to, step, 256);
}

/** One placed artwork as vector marks (its outlines bent or moved), recolored. */
export function artMarks(
  art: BrushArt,
  map: AlongMap,
  rigid: boolean,
  scale: number,
  recolor: (color: string) => string,
): VectorMark[] {
  const place = placedArt(art, map, rigid);
  return (art.marks ?? []).flatMap((mark): VectorMark[] => {
    const color = flatColor(mark.fill);
    const path = place(mark.path);
    if (!path.length) return [];
    const stroke = mark.stroke
      ? {
          ...mark.stroke,
          gradient: undefined,
          color: recolor(mark.stroke.color),
          width: mark.stroke.width * scale,
          ...(mark.stroke.dashes
            ? { dashes: mark.stroke.dashes.map((each) => each * scale) }
            : {}),
        }
      : undefined;
    return [
      {
        trace: (to) => tracePath(to, path, (point) => point),
        fill: color
          ? { type: 'color' as const, color: recolor(color) }
          : { type: 'none' as const },
        fillRule: mark.fillRule,
        ...(stroke ? { stroke } : {}),
        brushed: true,
        ...(mark.opacity < 1
          ? {
              mix: {
                opacity: mark.opacity,
                blend: 'source-over' as const,
                dx: 0,
                dy: 0,
              },
            }
          : {}),
      },
    ];
  });
}

/** What a nib strays by where it follows the pen (and the pen said it). */
function penDrivers(values: Values) {
  const samples = normalizePenSamples(values.brushPen);
  const driver = (key: string) => {
    const input = values[key];
    return input === 'random' || !PEN_INPUTS.includes(input as PenInput)
      ? undefined
      : (penReading(samples, input as Exclude<PenInput, 'random'>) ??
          undefined);
  };
  return {
    angle: driver('brushAngleBy'),
    roundness: driver('brushRoundnessBy'),
    size: driver('brushSizeBy'),
  };
}

/** Where an artwork lands for each copy or tile, and how it scales. */
type Placed = { art: BrushArt; map: AlongMap; rigid: boolean; scale: number };

/** Every artwork a brush places along `path`; null when its artwork is missing. */
function placements(
  values: Values,
  path: PathData,
  width: number,
  art: (id: string) => BrushArt | null,
  share?: (t: number) => number,
): Placed[] | null {
  const brush = brushOf(values);
  const size = (width * (Number(values.brushSize) || 100)) / 100;
  const side = art(String(values.brushArt ?? ''));
  const aspectOf = (each: BrushArt | null) =>
    each ? (each.bounds.width || 1) / (each.bounds.height || 1) : null;
  const along = {
    width: size,
    ...(share ? { share } : {}),
    flipAlong: values.brushFlipAlong === true,
    flipAcross: values.brushFlipAcross === true,
    adjust: values.brushOverlap === 'adjust',
  };
  if (brush === 'scatter') {
    if (!side) return null;
    const h = side.bounds.height || 1;
    const w = side.bounds.width || 1;
    return scatterCopies(path, {
      size,
      sizeVary: (Number(values.brushSizeVary) || 0) / 100,
      spacing: (Number(values.brushSpacing) || 100) / 100,
      spacingVary: (Number(values.brushSpacingVary) || 0) / 100,
      scatter: (Number(values.brushScatter) || 0) / 100,
      scatterVary: (Number(values.brushScatterVary) || 0) / 100,
      rotation: Number(values.brushRotation) || 0,
      rotationVary: Number(values.brushRotationVary) || 0,
      toPath: values.brushRotateTo === 'path',
      seed: Number(values.brushSeed) || 0,
    }).map((copy) => {
      const k = (size * copy.scale) / h;
      const cos = Math.cos(copy.angle);
      const sin = Math.sin(copy.angle);
      return {
        art: side,
        rigid: true,
        scale: k,
        map: (u, v) => {
          const x = (u - 0.5) * w * k;
          const y = v * h * k;
          return {
            x: copy.x + x * cos - y * sin,
            y: copy.y + x * sin + y * cos,
          };
        },
      };
    });
  }
  if (brush === 'art') {
    if (!side) return null;
    const fit = (
      ['stretch', 'proportional', 'guides'].includes(String(values.brushFit))
        ? values.brushFit
        : 'stretch'
    ) as ArtFit;
    return artMaps(path, {
      ...along,
      aspect: aspectOf(side) ?? 1,
      fit,
      guides: [
        (Number(values.brushGuideStart) || 0) / 100,
        Number(values.brushGuideEnd ?? 100) / 100,
      ],
    }).map((map) => ({
      art: side,
      map,
      rigid: false,
      scale: size / (side.bounds.height || 1),
    }));
  }
  if (brush === 'pattern') {
    const tiles = Object.fromEntries(
      (Object.entries(TILE_KEYS) as [PatternTile, string][]).map(
        ([tile, key]) => [tile, art(String(values[key] ?? ''))],
      ),
    ) as Record<PatternTile, BrushArt | null>;
    if (!Object.values(tiles).some(Boolean)) return null;
    const placed: PlacedTile[] = patternTiles(path, {
      ...along,
      aspects: Object.fromEntries(
        Object.entries(tiles).map(([tile, each]) => [tile, aspectOf(each)]),
      ),
      spacing: (Number(values.brushTileSpacing) || 0) / 100,
      fit: values.brushTileFit === 'space' ? 'space' : 'stretch',
      auto: {
        ...(isAutoCorner(values.brushOuterCorner)
          ? { outer: values.brushOuterCorner }
          : {}),
        ...(isAutoCorner(values.brushInnerCorner)
          ? { inner: values.brushInnerCorner }
          : {}),
      },
    });
    return placed.flatMap((tile) => {
      const each = tiles[tile.tile];
      return each
        ? [
            {
              art: each,
              map: tile.map,
              rigid: tile.rigid,
              scale: size / (each.bounds.height || 1),
            },
          ]
        : [];
    });
  }
  return [];
}

/**
 * What a layer's brush draws along `path` (pixels around its box's
 * middle), `width` pixels wide (its outline's width), as marks: a nib's
 * filled outline in `color`; the artwork's outlines placed along it; or,
 * for a bristle brush and artwork that is a picture, a mark only the
 * canvas paints (`painted`). `art` finds the artwork by id: only its
 * size and shape count, not where it is. Null when
 * the brush draws nothing of its own: none, or its artwork is missing
 * (the outline is then drawn plain).
 */
export function brushMarks(
  values: Values,
  {
    path,
    width,
    color,
    art,
    share,
  }: {
    path: PathData;
    width: number;
    color: Fill;
    art?: (id: string) => BrushArt | null;
    share?: (t: number) => number;
  },
): VectorMark[] | null {
  const brush = brushOf(values);
  if (brush === 'none' || !(width > 0)) return null;
  if (brush === 'calligraphic') {
    const outline = calligraphicStroke(path, {
      size: width,
      angle: Number(values.brushAngle) || 0,
      roundness: (Number(values.brushRoundness) || 100) / 100,
      angleVary: Number(values.brushAngleVary) || 0,
      roundnessVary: (Number(values.brushRoundnessVary) || 0) / 100,
      sizeVary: (Number(values.brushSizeVary) || 0) / 100,
      seed: Number(values.brushSeed) || 0,
      ...(share ? { share } : {}),
      by: penDrivers(values),
    });
    return [
      {
        trace: (to) => tracePath(to, outline, (point) => point),
        fill: color,
        outline: true,
      },
    ];
  }
  if (brush === 'bristle') {
    const lines = bristleLines(path, {
      width,
      shape: (BRISTLE_SHAPES.includes(values.brushShape as BristleShape)
        ? values.brushShape
        : 'round-point') as BristleShape,
      length: (Number(values.brushBristleLength) || 100) / 100,
      density: (Number(values.brushDensity) || 50) / 100,
      thickness: (Number(values.brushThickness) || 50) / 100,
      paint: (Number(values.brushPaint) || 75) / 100,
      stiffness: (Number(values.brushStiffness) || 50) / 100,
      seed: Number(values.brushSeed) || 0,
    });
    const painted: BrushPainting = {
      type: 'bristles',
      color: flatColor(color) ?? String(values.stroke ?? '#000000'),
      lines,
    };
    return [{ trace: () => {}, fill: { type: 'none' }, painted }];
  }
  const placed = placements(values, path, width, art ?? (() => null), share);
  if (!placed) return null;
  const marks: VectorMark[] = [];
  type Picture = NonNullable<BrushArt['picture']>;
  const pictures = new Map<Picture, { map: AlongMap; rigid: boolean }[]>();
  const recolors = new Map<BrushArt, (color: string) => string>();
  for (const each of placed) {
    if (each.art.marks) {
      let recolor = recolors.get(each.art);
      if (!recolor) {
        recolor = recolorer(values, each.art);
        recolors.set(each.art, recolor);
      }
      marks.push(
        ...artMarks(each.art, each.map, each.rigid, each.scale, recolor),
      );
    } else if (each.art.picture) {
      const list = pictures.get(each.art.picture) ?? [];
      list.push({ map: each.map, rigid: each.rigid });
      pictures.set(each.art.picture, list);
    }
  }
  const colorize = (
    BRUSH_COLORIZE.includes(values.brushColorize as BrushColorize)
      ? values.brushColorize
      : 'none'
  ) as BrushColorize;
  for (const [picture, places] of pictures) {
    marks.push({
      trace: () => {},
      fill: { type: 'none' },
      painted: {
        type: 'picture',
        picture,
        places,
        colorize,
        stroke: String(values.stroke ?? '#000000'),
      },
    });
  }
  return marks;
}
