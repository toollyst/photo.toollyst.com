import {
  DASH_KEYS,
  type FormValues,
  GOOGLE_FONTS,
  mapPath,
  type PathData,
  type PathXY,
  type Size,
  type SvgDrawing,
  type SvgItem,
  type SvgPaint,
  type SvgPart,
} from '@photo/engine';

import type { PhotoDocument, Step, StepGroup } from './document';
import type { Edit } from './edit';
import { MIN_SIDE, placePath, turnedPlacement } from './place';
import { BOARD_TOOL } from './read';
import { pathFits } from './text-path';

/*
 * An SVG drawing (engine `readSvg`) put on a photo as layers: each of its
 * groups a layer (a board) on top, its paths as path layers, rectangles and
 * ellipses as shapes, text as text, pictures as Pixels, each clip path
 * as its layer's (or its group's) vector mask. The drawing is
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

/** A CSS or font weight as one a text layer has: 400, 700 or 900. */
export const weightFor = (weight: number) =>
  weight >= 800 ? 900 : weight >= 600 ? 700 : 400;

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
    size: clamp((size / short) * 100, 1, 40),
    color: item.color,
    align:
      item.anchor === 'start'
        ? 'left'
        : item.anchor === 'end'
          ? 'right'
          : 'center',
    lineHeight,
    ...(item.letterSpacing
      ? { letterSpacing: clamp(item.letterSpacing, -10, 60) }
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

/** A fill as a layer's fill props, and how see-through it is. */
function fillValues(paint: SvgPaint | null): {
  values: FormValues;
  opacity: number;
} {
  if (!paint) return { values: { fill: 'transparent' }, opacity: 1 };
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
    .map((n) => clamp(((n * scale) / short) * 100, 0, 20));
  return {
    strokeWidth: clamp(((item.strokeWidth * scale) / short) * 100, 0.01, 10),
    stroke: paint.kind === 'color' ? paint.color : paint.from,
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
    const fill = fillValues(item.fill);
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
        const fill = fillValues(item.fill);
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
  /**
   * A group's layer (in `parent`) with what it holds, groups in it as
   * layers in it: its steps, or none when nothing in it came in.
   */
  const layerOf = (
    group: { name: string; opacity: number; clip?: PathData; items: SvgPart[] },
    layerName: string,
    parent?: string,
  ): { groupId: string; steps: Step[] } | null => {
    const groupId = crypto.randomUUID();
    const made = group.items.flatMap((item): Step[] => {
      if (item.type === 'group') {
        return layerOf(item, item.name || layerName, groupId)?.steps ?? [];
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
    const own: Step = {
      id: crypto.randomUUID(),
      toolId: BOARD_TOOL,
      values: {
        opacity: Math.round(group.opacity * 100),
        ...maskOf(group.clip),
      },
      enabled: true,
      groupId,
    };
    return { groupId, steps: [own, ...made] };
  };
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
    steps: [...photo.steps, ...added],
    groups,
    selection: { kind: 'group', groupId: layerIds[layerIds.length - 1] },
    result: {
      layerIds,
      stepIds: added
        .filter((step) => step.toolId !== BOARD_TOOL)
        .map((step) => step.id),
    },
  };
}

/** The pictures a drawing has in it (their hrefs), in order, in groups in groups too. */
export function svgPictures(drawing: Pick<SvgDrawing, 'groups'>): string[] {
  const of = (items: SvgPart[]): string[] =>
    items.flatMap((item) =>
      item.type === 'group'
        ? of(item.items)
        : item.type === 'image'
          ? [item.href]
          : [],
    );
  return drawing.groups.flatMap((group) => of(group.items));
}
