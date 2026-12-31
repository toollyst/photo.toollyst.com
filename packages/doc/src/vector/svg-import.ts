import {
  DASH_KEYS,
  type FormValues,
  GOOGLE_FONTS,
  mapPath,
  type PathData,
  type PathXY,
  paintColor,
  recolorMarkup,
  type Size,
  type SvgDrawing,
  type SvgFilter,
  type SvgItem,
  type SvgMask,
  type SvgPaint,
  type SvgPart,
  type SvgPattern,
} from '@photo/engine';

import type { PhotoDocument, Step, StepGroup } from '../document';
import type { Edit } from '../edit';
import { MIN_SIDE, placePath, turnedPlacement } from '../layers/place';
import { withinRange } from '../prop-range';
import { BOARD_TOOL } from '../read';
import { pathFits } from '../text/text-path';

/*
 * An SVG drawing (engine `readSvg`) put on a photo as layers: each of its
 * groups a layer (a board) on top, its paths as path layers, rectangles and
 * ellipses as shapes, text as text, pictures as Pixels, each clip path
 * as its layer's (or its group's) vector mask, each mask a hidden layer
 * the masked one is clipped by (by brightness, Illustrator's opacity mask),
 * each pattern a hidden layer its fills repeat (Make Pattern), a filter's
 * shadows its layer's style and its blur a blur on it. The drawing is
 * fitted into the picture the layers draw on, kept in proportion and
 * centred. Pictures need their files kept as assets first (by the window):
 * `assets` maps each picture's `href` to its asset id; any without one is
 * left out.
 */

/** The text layer's font for a CSS font-family list: a Google family we offer, or the nearest device kind. */
export function fontForFamily(family: string): string {
  const names = family
    .split(',')
    .map((name) => name.trim().replace(/^['"]|['"]$/g, ''));
  for (const name of names) {
    const lower = name.toLowerCase();
    const google = GOOGLE_FONTS.find(
      (each) => each.family.toLowerCase() === lower,
    );
    if (google) return `g:${google.family}`;
    if (lower === 'serif' || /times|georgia|garamond/.test(lower)) {
      return 'serif';
    }
    if (lower === 'monospace' || /mono|courier|consol/.test(lower)) {
      return 'mono';
    }
    if (lower === 'cursive' || /comic|hand|script/.test(lower)) return 'hand';
    if (/impact/.test(lower)) return 'impact';
    if (lower === 'sans-serif' || lower === 'system-ui') return 'sans';
  }
  return 'sans';
}

/** A CSS or font weight as one a text layer has: a hundred, 100 to 900. */
export const weightFor = (weight: number) =>
  Number.isFinite(weight)
    ? Math.min(900, Math.max(100, Math.round(weight / 100) * 100))
    : 400;

const clamp = (n: number, min: number, max: number) =>
  Math.min(max, Math.max(min, n));

/**
 * Text set from a point, as SVG's `<text>` and Photoshop's point text are:
 * the start of its first baseline (`x`, `y`, in pixels of the frame), how
 * the lines hang from it (`anchor`), turned by `angle` (radians). `size` is
 * in pixels, `lineHeight` per size, `opacity` 0–1.
 */
export type PointText = {
  text: string;
  font: string;
  weight: number;
  /** Set in italics. */
  italic?: boolean;
  size: number;
  color: string;
  anchor: 'start' | 'middle' | 'end';
  x: number;
  y: number;
  angle: number;
  lineHeight: number;
  opacity: number;
  /** Room between letters, % of the size. */
  letterSpacing?: number;
};

/**
 * A text layer's values for text set from a point: free, in a box wide
 * enough that no line breaks, so it keeps its size and its lines.
 */
export function pointTextValues(item: PointText, frame: Size): FormValues {
  const short = Math.min(frame.width, frame.height);
  const { size } = item;
  const lines = item.text.split('\n');
  const longest = Math.max(...lines.map((line) => line.length));
  const lineHeight = clamp(item.lineHeight, 0.7, 3);
  // Wide enough that no line breaks: the text keeps its size and lines.
  const width = longest * size * 0.7 + size;
  const height = size * (1 + lineHeight * (lines.length - 1)) + size * 0.4;
  // The box from the first baseline's start, by how the text is anchored.
  const left =
    item.anchor === 'start' ? 0 : item.anchor === 'end' ? -width : -width / 2;
  return {
    text: item.text,
    font: item.font,
    weight: item.weight,
    ...(item.italic ? { italic: true } : {}),
    size: withinRange('text', 'size', (size / short) * 100),
    color: item.color,
    align:
      item.anchor === 'start'
        ? 'left'
        : item.anchor === 'end'
          ? 'right'
          : 'center',
    lineHeight,
    ...(item.letterSpacing
      ? {
          letterSpacing: withinRange(
            'text',
            'letterSpacing',
            item.letterSpacing,
          ),
        }
      : {}),
    position: 'free',
    fit: 'wrap',
    placement: turnedPlacement(
      // The em's top sits about 0.8 em above the baseline.
      { x: left, y: -size * 0.8, width, height },
      { cx: item.x, cy: item.y, angle: item.angle },
      frame,
    ).placement,
    opacity: Math.round(item.opacity * 100),
  };
}

/** A fill as a layer's fill props, and how see-through it is; a pattern's by `pattern`. */
function fillValues(
  paint: SvgPaint | null,
  pattern: (paint: SvgPattern) => FormValues,
): {
  values: FormValues;
  opacity: number;
} {
  if (!paint) return { values: { fill: 'transparent' }, opacity: 1 };
  if (paint.kind === 'pattern') {
    return { values: pattern(paint), opacity: paint.opacity };
  }
  if (paint.kind === 'color') {
    return {
      values: {
        fillStyle: 'solid',
        fill: paint.opacity > 0 ? paint.color : 'transparent',
      },
      opacity: paint.opacity,
    };
  }
  return {
    values:
      paint.kind === 'radial'
        ? {
            fillStyle: 'radial',
            fill: paint.from,
            fillEnd: paint.to,
            fillStops: paint.stops,
          }
        : {
            fillStyle: 'gradient',
            fill: paint.from,
            fillEnd: paint.to,
            fillStops: paint.stops,
            fillAngle: Math.round(paint.angle),
          },
    opacity: paint.opacity,
  };
}

/** An outline as a layer's stroke props, its width a share of the short side. */
function strokeValues(
  item: Extract<SvgItem, { type: 'path' | 'shape' }>,
  scale: number,
  short: number,
): FormValues {
  const paint = item.stroke;
  if (!paint || item.strokeWidth <= 0) return { strokeWidth: 0 };
  // Its own dashes, up to the three pairs a layer holds, in % of the short side.
  const lengths = item.dashes
    .slice(0, DASH_KEYS.length)
    .map((n, k) =>
      withinRange('path', DASH_KEYS[k], ((n * scale) / short) * 100),
    );
  return {
    strokeWidth: withinRange(
      'path',
      'strokeWidth',
      ((item.strokeWidth * scale) / short) * 100,
    ),
    stroke: paintColor(paint),
    cap: item.cap,
    join: item.join,
    miterLimit: item.miterLimit,
    ...(lengths.length
      ? {
          dash: 'custom',
          ...Object.fromEntries(
            DASH_KEYS.map((key, i) => [
              key,
              Math.round((lengths[i] ?? 0) * 100) / 100,
            ]),
          ),
        }
      : { dash: item.dash }),
  };
}

/**
 * Puts an SVG drawing on the photo as layers on top (see above). `frame`
 * is the picture the layers draw on, in pixels; `name` names its layers
 * (a group's own name first). One undo; the result is the layers' ids and
 * every step's. Null when nothing in it came in.
 */
export function importSvgLayers(
  photo: PhotoDocument,
  drawing: SvgDrawing,
  {
    frame,
    name,
    assets = {},
  }: { frame: Size; name: string; assets?: Record<string, string> },
): Edit<{ layerIds: string[]; stepIds: string[] }> | null {
  const scale = Math.min(
    frame.width / drawing.width,
    frame.height / drawing.height,
  );
  const ox = (frame.width - drawing.width * scale) / 2;
  const oy = (frame.height - drawing.height * scale) / 2;
  const short = Math.min(frame.width, frame.height);
  const at = (p: PathXY): PathXY => ({
    x: p.x * scale + ox,
    y: p.y * scale + oy,
  });
  const toFrame = (path: PathData): PathData => mapPath(path, at);
  /** A clip path as a vector mask: hard-edged, in 0–1 of the picture. */
  const maskOf = (clip: PathData | undefined): FormValues =>
    clip
      ? {
          mask: 'path',
          maskPath: mapPath(clip, (p) => {
            const q = at(p);
            return { x: q.x / frame.width, y: q.y / frame.height };
          }),
          maskFeather: 0,
        }
      : {};

  const pathStep = (
    item: Extract<SvgItem, { type: 'path' | 'shape' }>,
    path: PathData,
  ): FormValues | null => {
    // A fill alone fills open subpaths too, as SVG does.
    const drawn = toFrame(
      item.fill && !item.stroke
        ? path.map((subpath) => ({ ...subpath, closed: true }))
        : path,
    );
    if (!drawn.length || !pathFits(drawn)) return null;
    const fill = fillValues(item.fill, patternValues);
    return {
      ...placePath(drawn, frame),
      ...fill.values,
      fillRule: item.fillRule,
      ...strokeValues(item, scale, short),
      opacity: Math.round(
        item.opacity *
          (item.fill ? fill.opacity : (item.stroke?.opacity ?? 1)) *
          100,
      ),
    };
  };

  const stepFor = (item: SvgItem): Pick<Step, 'toolId' | 'values'> | null => {
    const step = drawnStep(item);
    return step && item.clip
      ? { ...step, values: { ...step.values, ...maskOf(item.clip) } }
      : step;
  };

  const drawnStep = (item: SvgItem): Pick<Step, 'toolId' | 'values'> | null => {
    switch (item.type) {
      case 'path': {
        const values = pathStep(item, item.path);
        return values ? { toolId: 'layer:path', values } : null;
      }
      case 'shape': {
        const width = item.box.width * scale;
        const height = item.box.height * scale;
        // Smaller than a box can be: a path keeps its true size.
        if (
          width < frame.width * MIN_SIDE ||
          height < frame.height * MIN_SIDE
        ) {
          const values = pathStep(item, item.path);
          return values ? { toolId: 'layer:path', values } : null;
        }
        const centre = at({ x: item.box.cx, y: item.box.cy });
        const fill = fillValues(item.fill, patternValues);
        return {
          toolId: 'layer:shape',
          values: {
            shape: item.shape,
            placement: turnedPlacement(
              { x: -width / 2, y: -height / 2, width, height },
              { cx: centre.x, cy: centre.y, angle: item.box.angle },
              frame,
            ).placement,
            ...fill.values,
            ...strokeValues(item, scale, short),
            radius: clamp(
              ((item.radius * scale) / Math.min(width, height)) * 100,
              0,
              50,
            ),
            opacity: Math.round(item.opacity * fill.opacity * 100),
          },
        };
      }
      case 'text': {
        const start = at({ x: item.x, y: item.y });
        return {
          toolId: 'layer:text',
          values: pointTextValues(
            {
              text: item.text,
              font: fontForFamily(item.family),
              weight: weightFor(item.weight),
              italic: item.italic,
              size: item.size * scale,
              color: item.color,
              anchor: item.anchor,
              x: start.x,
              y: start.y,
              angle: item.angle,
              lineHeight: item.lineHeight / item.size,
              opacity: item.opacity,
            },
            frame,
          ),
        };
      }
      case 'image': {
        const asset = assets[item.href];
        if (!asset) return null;
        const width = item.box.width * scale;
        const height = item.box.height * scale;
        const centre = at({ x: item.box.cx, y: item.box.cy });
        return {
          toolId: 'layer:bitmap',
          values: {
            asset,
            placement: turnedPlacement(
              { x: -width / 2, y: -height / 2, width, height },
              { cx: centre.x, cy: centre.y, angle: item.box.angle },
              frame,
            ).placement,
            opacity: Math.round(item.opacity * 100),
          },
        };
      }
    }
  };

  const added: Step[] = [];
  const groups: Record<string, StepGroup> = { ...photo.groups };
  const layerIds: string[] = [];
  const named = drawing.groups.length > 1;
  /** Hidden layers that patterns repeat, under everything, by pattern. */
  const swatches = new Map<string, string>();
  const swatchSteps: Step[] = [];
  /** A layer made hidden: a mask or a pattern, drawn only through what uses it. */
  const hide = (groupId: string) => {
    groups[groupId] = { ...groups[groupId], enabled: false };
  };

  /** A pattern fill's props: its artwork a hidden layer (one per pattern), repeated as a grid. */
  function patternValues(paint: SvgPattern): FormValues {
    let art = swatches.get(paint.key);
    if (!art) {
      const made = layerOf(
        { name: '', opacity: 1, items: paint.items },
        `Pattern ${swatches.size + 1}`,
      );
      if (!made) return { fillStyle: 'solid', fill: paint.color };
      hide(made.groupId);
      swatchSteps.push(...made.steps);
      art = made.groupId;
      swatches.set(paint.key, art);
    }
    const gap = (tile: number, side: number) =>
      Math.round(clamp((tile / side - 1) * 100, -90, 400));
    return {
      fillStyle: 'pattern',
      fillPattern: 'art',
      fillPatternArt: art,
      fill: paint.color,
      fillPatternTile: 'grid',
      fillPatternGapX: gap(paint.tile.width, paint.art.width),
      fillPatternGapY: gap(paint.tile.height, paint.art.height),
      fillPatternSize:
        Math.round(
          withinRange(
            'shape',
            'fillPatternSize',
            ((paint.art.width * scale) / short) * 100,
          ) * 10_000,
        ) / 10_000,
      fillPatternAngle: Math.round(paint.angle),
      fillPatternBackground: 'transparent',
    };
  }

  /** A mask as a hidden layer (in `parent`), and the values that clip by it. */
  const maskLayer = (
    mask: SvgMask,
    parent?: string,
  ): { steps: Step[]; values: FormValues } => {
    const made = layerOf(
      { name: '', opacity: 1, items: mask.items },
      'Mask',
      parent,
    );
    if (!made) return { steps: [], values: {} };
    hide(made.groupId);
    return {
      steps: made.steps,
      values: {
        mask: 'layer',
        maskLayer: made.groupId,
        maskLuminance: !mask.alpha,
        maskFeather: 0,
        maskInvert: false,
      },
    };
  };

  type Layered = {
    name: string;
    opacity: number;
    clip?: PathData;
    mask?: SvgMask;
    filter?: SvgFilter;
    items: SvgPart[];
  };
  /** A length in the drawing's pixels as % of the picture's shorter side, to a ten-thousandth (the layer keeps it within its range). */
  const share = (px: number) =>
    Math.round(Math.max(0, ((px * scale) / short) * 100) * 10_000) / 10_000;
  /** A filter's shadows as a layer's style values: the first drop and inner one. */
  const styleOfFilter = (filter: SvgFilter | undefined): FormValues => {
    if (!filter) return {};
    const values: FormValues = {};
    const drop = filter.shadows.find((each) => !each.inner);
    const inner = filter.shadows.find((each) => each.inner);
    for (const [shadow, key, spread] of [
      [drop, 'styleShadow', 'styleShadowSpread'],
      [inner, 'styleInnerShadow', 'styleInnerShadowChoke'],
    ] as const) {
      if (!shadow) continue;
      // The light comes from the other side of where the shadow falls.
      const angle = (Math.atan2(shadow.dy, -shadow.dx) * 180) / Math.PI;
      // The style's size is where its fade ends: grown, then two
      // deviations; its spread is the solid share of it.
      const grown = shadow.spread ?? 0;
      const reach = grown + shadow.blur * 2;
      Object.assign(values, {
        [key]: true,
        [`${key}Color`]: shadow.color,
        [`${key}Opacity`]: Math.round(shadow.opacity * 100),
        [`${key}Angle`]: Math.round(angle),
        [`${key}Distance`]: share(Math.hypot(shadow.dx, shadow.dy)),
        [`${key}Size`]: share(reach),
        [spread]: reach > 0 ? Math.round((grown / reach) * 100) : 0,
        [`${key}Blend`]: 'source-over',
      });
    }
    if (filter.overlay) {
      Object.assign(values, {
        styleOverlay: true,
        styleOverlayColor: filter.overlay.color,
        styleOverlayOpacity: Math.round(filter.overlay.opacity * 100),
        styleOverlayBlend: 'source-over',
      });
    }
    return values;
  };
  /** A filter's change of colors as a step on the layer: Channel mixer, or a color table. */
  const colorsOfFilter = (
    filter: SvgFilter | undefined,
    groupId: string,
  ): Step[] => {
    // With transfer functions: the steps as an SVG filter, worked out
    // pixel by pixel, never through a table (a discrete step stays crisp,
    // a gamma exact; the user's decision, 2026-10-23).
    if (filter?.recolor) {
      return [
        {
          id: crypto.randomUUID(),
          toolId: 'layer:svg-filter',
          values: {
            filter: recolorMarkup(filter.recolor),
            unit: 1,
            originX: 0,
            originY: 0,
          },
          enabled: true,
          groupId,
        },
      ];
    }
    const colors = filter?.colors;
    if (!colors) return [];
    const percent = (n: number) =>
      Math.round(clamp(n * 100, -200, 200) * 10) / 10;
    const values: FormValues = filter.linearColors ? { linear: true } : {};
    ['red', 'green', 'blue'].forEach((output, row) => {
      ['Red', 'Green', 'Blue', 'Constant'].forEach((source, col) => {
        values[`${output}${source}`] = percent(colors[row * 4 + col]);
      });
    });
    return [
      {
        id: crypto.randomUUID(),
        toolId: 'layer:channel-mixer',
        values,
        enabled: true,
        groupId,
      },
    ];
  };
  /** A filter that does more than the rest can say, whole, as an SVG filter on the layer. */
  const svgFilterOf = (
    filter: SvgFilter | undefined,
    groupId: string,
  ): Step[] =>
    filter?.svg
      ? [
          {
            id: crypto.randomUUID(),
            toolId: 'layer:svg-filter',
            values: {
              filter: filter.svg.markup,
              unit: Math.round(filter.svg.unit * scale * 10000) / 10000,
              originX: filter.svg.originX,
              originY: filter.svg.originY,
            },
            enabled: true,
            groupId,
          },
        ]
      : [];
  /** A filter's blur as a step on the layer: what is on it blurred. */
  const blurOfFilter = (
    filter: SvgFilter | undefined,
    groupId: string,
  ): Step[] =>
    filter?.blur
      ? [
          {
            id: crypto.randomUUID(),
            toolId: 'layer:blur',
            values: {
              method: 'gaussian',
              radius: withinRange('blur', 'radius', share(filter.blur)),
            },
            enabled: true,
            groupId,
          },
        ]
      : [];
  /**
   * A group's layer (in `parent`) with what it holds, groups in it as
   * layers in it: its steps (its mask's hidden layer first), or none when
   * nothing in it came in.
   */
  function layerOf(
    group: Layered,
    layerName: string,
    parent?: string,
  ): { groupId: string; steps: Step[] } | null {
    // A layer has one mask: its clip goes on a layer in it.
    if (group.mask && group.clip) {
      return layerOf(
        {
          name: group.name,
          opacity: group.opacity,
          mask: group.mask,
          filter: group.filter,
          items: [
            {
              type: 'group',
              name: group.name,
              opacity: 1,
              clip: group.clip,
              items: group.items,
            },
          ],
        },
        layerName,
        parent,
      );
    }
    const groupId = crypto.randomUUID();
    const made = group.items.flatMap((item): Step[] => {
      if (item.type === 'group') {
        return layerOf(item, item.name || layerName, groupId)?.steps ?? [];
      }
      if (item.mask || item.filter) {
        // A masked or filtered thing is a layer of its own, the mask and
        // the filter its layer's.
        return (
          layerOf(
            {
              name: item.name,
              opacity: 1,
              mask: item.mask,
              filter: item.filter,
              items: [{ ...item, mask: undefined, filter: undefined }],
            },
            item.name || layerName,
            groupId,
          )?.steps ?? []
        );
      }
      const step = stepFor(item);
      return step
        ? [{ id: crypto.randomUUID(), ...step, enabled: true, groupId }]
        : [];
    });
    if (!made.length) return null;
    groups[groupId] = {
      id: groupId,
      name: layerName,
      enabled: true,
      board: true,
      ...(parent ? { parent } : {}),
    };
    const masked = group.mask
      ? maskLayer(group.mask, parent)
      : { steps: [], values: {} };
    const own: Step = {
      id: crypto.randomUUID(),
      toolId: BOARD_TOOL,
      values: {
        opacity: Math.round(group.opacity * (group.filter?.opacity ?? 1) * 100),
        ...maskOf(group.clip),
        ...masked.values,
        ...styleOfFilter(group.filter),
      },
      enabled: true,
      groupId,
    };
    return {
      groupId,
      steps: [
        ...masked.steps,
        own,
        ...made,
        ...colorsOfFilter(group.filter, groupId),
        ...blurOfFilter(group.filter, groupId),
        ...svgFilterOf(group.filter, groupId),
      ],
    };
  }
  drawing.groups.forEach((group, index) => {
    const made = layerOf(
      group,
      group.name || (named ? `${name} ${index + 1}` : name),
    );
    if (!made) return;
    layerIds.push(made.groupId);
    added.push(...made.steps);
  });
  if (!layerIds.length) return null;
  return {
    label: `Import ${name}`,
    steps: [...photo.steps, ...swatchSteps, ...added],
    groups,
    selection: { kind: 'group', groupId: layerIds[layerIds.length - 1] },
    result: {
      layerIds,
      stepIds: [...swatchSteps, ...added]
        .filter((step) => step.toolId !== BOARD_TOOL)
        .map((step) => step.id),
    },
  };
}

/**
 * The pictures a drawing has in it (their hrefs), in order, in groups in
 * groups too; then those in its masks and patterns (after, so a picture's
 * place in the list stays what it was before they came in).
 */
export function svgPictures(drawing: Pick<SvgDrawing, 'groups'>): string[] {
  const drawn = (items: SvgPart[]): string[] =>
    items.flatMap((item) =>
      item.type === 'group'
        ? drawn(item.items)
        : item.type === 'image'
          ? [item.href]
          : [],
    );
  const all = (items: SvgPart[]) => [...drawn(items), ...within(items)];
  const masked = (part: { mask?: SvgMask }) =>
    part.mask ? all(part.mask.items) : [];
  const within = (items: SvgPart[]): string[] =>
    items.flatMap((item) => [
      ...masked(item),
      ...(item.type === 'group'
        ? within(item.items)
        : 'fill' in item && item.fill?.kind === 'pattern'
          ? all(item.fill.items)
          : []),
    ]);
  const first = drawing.groups.flatMap((group) => drawn(group.items));
  const more = drawing.groups.flatMap((group) => [
    ...masked(group),
    ...within(group.items),
  ]);
  return [...first, ...more.filter((href) => !first.includes(href))];
}
