import {
  type Area,
  type AreaShape,
  type Brush,
  CHARACTER_KEYS,
  colorSettingsOf,
  isAreaKept,
  isUnit,
  normalizeArea,
  normalizeAreaShape,
  normalizeBrush,
  PARAGRAPH_KEYS,
  type Placement,
  perspectiveGridOf,
  runStyle,
} from '@photo/engine';
import type { KeptPicture } from '../area/area-kept';
import { sampleSizeOf } from '../canvas/color-samples';
import { MEASURE_KEYS } from '../canvas/measure-records';
import type {
  ColorSamples,
  CountGroup,
  DataSet,
  DocumentLayout,
  DocumentLibrary,
  DocumentVariable,
  DocumentVariables,
  FontFile,
  FromLibrary,
  LayerComp,
  MeasureRecord,
  NamedStyle,
  PhotoDocument,
  PlacedGuide,
  PlacedSlant,
  SavedChannel,
  SavedView,
  Selection,
  Slice,
  SliceScale,
  Step,
  StepGroup,
  Swatch,
} from '../document';
import { keptOf, validSelection } from '../edit';
import { keptPace } from '../layers/blend-pace';
import { lightOf } from '../layers/global-light';
import { graphicLook } from '../layers/graphic-style';
import type { LiveBlend } from '../layers/live-blend';
import { cleanParents } from '../read';
import { type CustomShape, readCustomShape } from '../vector/custom-shapes';
import type { ObjectsOnPath } from '../vector/objects-on-path';
import { inkOf } from '../vector/spot-inks';

/*
 * A document kept outside the editor (a work, a project file) carries the
 * version of its shape. This app reads only its own version: nothing was
 * released before it (2026-10-23), so no older shape is read.
 */

/** The shape of a document as this version of the app writes it. */
export const DOCUMENT_VERSION = 11;

/** A document as it is kept: its shape's version, then its steps and groups. */
export type SavedDocument = PhotoDocument & { version: number };

/** The document as it is kept, with this version: its own steps, never changed in place. */
export const savedDocument = (document: PhotoDocument): SavedDocument => ({
  version: DOCUMENT_VERSION,
  steps: document.steps,
  groups: document.groups,
  selection: document.selection,
  ...(document.area ? { area: document.area } : {}),
  ...keptOf(document),
});

const texts = new WeakMap<Step, string>();

const textOf = (step: Step): string => {
  const known = texts.get(step);
  if (known !== undefined) return known;
  const text = JSON.stringify(step);
  texts.set(step, text);
  return text;
};

/**
 * A document as its file has it (JSON). It is written after every edit,
 * thousands of layers and all, on the screen's own thread: a step is put
 * into words once, for as long as it is that step.
 */
export function documentText({ steps, ...rest }: SavedDocument): string {
  const others = JSON.stringify(rest).slice(1);
  return `{"steps":[${steps.map(textOf).join(',')}],${others}`;
}

const PARAGRAPH = new Set<string>(PARAGRAPH_KEYS);
const CHARACTER = new Set<string>(CHARACTER_KEYS);

/** Named things as kept: those that read, under unique ids. */
function namedOf<T>(
  kept: unknown,
  read: (item: Record<string, unknown>) => T | null,
): T[] {
  if (!Array.isArray(kept)) return [];
  const seen = new Set<string>();
  return kept.flatMap((item) => {
    if (!isObject(item) || typeof item.id !== 'string' || !item.id) return [];
    if (seen.has(item.id)) return [];
    const made = read(item);
    if (!made) return [];
    seen.add(item.id);
    const from = fromOf(item.from);
    return [from ? { ...made, from } : made];
  });
}

/** What of the shared library something came from, as kept. */
function fromOf(kept: unknown): FromLibrary | undefined {
  if (!isObject(kept)) return undefined;
  const { id, was, left, by, picture } = kept;
  if (typeof id !== 'string' || typeof was !== 'string') return undefined;
  return {
    id,
    was,
    ...(typeof left === 'string' ? { left } : {}),
    ...(typeof by === 'number' && by > 0 && Number.isFinite(by) ? { by } : {}),
    ...(picture === true ? { picture } : {}),
  };
}

const nameOf = (item: Record<string, unknown>, otherwise: string) =>
  typeof item.name === 'string' && item.name ? item.name : otherwise;

/** A library as kept: swatches with a color, styles of known settings, font files. */
export function libraryOf(kept: unknown): DocumentLibrary {
  if (!isObject(kept)) return {};
  const swatches = namedOf<Swatch>(kept.swatches, (item) =>
    typeof item.color === 'string' && item.color
      ? {
          id: item.id as string,
          name: nameOf(item, item.color),
          color: item.color,
          global: item.global === true,
          ...(inkOf(item.ink) ? { ink: inkOf(item.ink) ?? undefined } : {}),
          ...(typeof item.group === 'string' && item.group
            ? { group: item.group }
            : {}),
        }
      : null,
  );
  const styles = (list: unknown, paragraph: boolean) =>
    namedOf<NamedStyle<Record<string, unknown>>>(list, (item) => {
      const all = runStyle(item.style) as Record<string, unknown>;
      const { size } = isObject(item.style) ? item.style : {};
      const style = {
        // A paragraph style sets how its letters look too.
        ...Object.fromEntries(
          Object.entries(all).filter(
            ([key]) => CHARACTER.has(key) || (paragraph && PARAGRAPH.has(key)),
          ),
        ),
        ...(typeof size === 'number' && size > 0 && Number.isFinite(size)
          ? { size }
          : {}),
      };
      return {
        id: item.id as string,
        name: nameOf(item, paragraph ? 'Paragraph style' : 'Character style'),
        style,
      };
    });
  const characterStyles = styles(kept.characterStyles, false);
  const paragraphStyles = styles(kept.paragraphStyles, true);
  const graphicStyles = namedOf<NamedStyle<Record<string, unknown>>>(
    kept.graphicStyles,
    (item) => ({
      id: item.id as string,
      name: nameOf(item, 'Graphic style'),
      style: graphicLook(item.style),
    }),
  );
  const text = (item: Record<string, unknown>, key: string) =>
    typeof item[key] === 'string' ? (item[key] as string) : '';
  const fonts = namedOf<FontFile>(kept.fonts, (item) => ({
    id: item.id as string,
    name: nameOf(item, 'Font'),
    family: text(item, 'family'),
    style: text(item, 'style'),
  }));
  const brushes = namedOf<NamedStyle<Brush>>(kept.brushes, (item) => ({
    id: item.id as string,
    name: nameOf(item, 'Brush'),
    style: normalizeBrush(item.style) ?? {},
  }));
  const shapes = namedOf<NamedStyle<CustomShape>>(kept.shapes, (item) => {
    const style = readCustomShape(item.style);
    return style
      ? { id: item.id as string, name: nameOf(item, 'Shape'), style }
      : null;
  });
  return {
    ...(swatches.length ? { swatches } : {}),
    ...(characterStyles.length ? { characterStyles } : {}),
    ...(paragraphStyles.length ? { paragraphStyles } : {}),
    ...(graphicStyles.length ? { graphicStyles } : {}),
    ...(fonts.length ? { fonts } : {}),
    ...(brushes.length ? { brushes } : {}),
    ...(shapes.length ? { shapes } : {}),
  };
}

const finite = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

/** A layout as kept: guides that read, a sound grid, a known unit, a resolution, a perspective grid. */
export function layoutOf(kept: unknown): DocumentLayout {
  if (!isObject(kept)) return {};
  const guides = namedOf<PlacedGuide>(kept.guides, (item) =>
    (item.axis === 'x' || item.axis === 'y') && finite(item.at)
      ? { id: item.id as string, axis: item.axis, at: item.at }
      : null,
  );
  const slants = namedOf<PlacedSlant>(kept.slants, ({ id, x, y, angle }) =>
    finite(x) && finite(y) && finite(angle)
      ? { id: id as string, x, y, angle }
      : null,
  );
  const grid = kept.grid;
  const ppi = kept.ppi;
  return {
    ...(guides.length ? { guides } : {}),
    ...(slants.length ? { slants } : {}),
    ...(isObject(grid) && finite(grid.every) && grid.every > 0
      ? {
          grid: {
            every: grid.every,
            subdivisions:
              finite(grid.subdivisions) && grid.subdivisions >= 1
                ? Math.round(grid.subdivisions)
                : 1,
            visible: grid.visible === true,
          },
        }
      : {}),
    ...(kept.snap === false ? { snap: false } : {}),
    ...(isUnit(kept.units) && kept.units !== 'px' ? { units: kept.units } : {}),
    ...(finite(ppi) && ppi > 0 ? { ppi } : {}),
    ...(finite(kept.bleed) && kept.bleed > 0 ? { bleed: kept.bleed } : {}),
    ...(isObject(kept.zero) && finite(kept.zero.x) && finite(kept.zero.y)
      ? { zero: { x: kept.zero.x, y: kept.zero.y } }
      : {}),
    ...measuredOf(kept.scale, kept.records),
    ...perspectiveOf(kept.perspective),
    ...groundIn(kept.ground),
    ...colorOf(kept.color),
    ...countsOf(kept.counts),
    ...samplesKept(kept.samples),
    ...viewsKept(kept.views),
    ...slicesOf(kept.slices, kept.sliceScales),
    ...(typeof kept.clippingPath === 'string'
      ? { clippingPath: kept.clippingPath }
      : {}),
    ...lightOf(kept.light),
    ...liveBlendsOf(kept.blends),
    ...onPathOf(kept.onPath),
  };
}

const RECORDED = ['line', 'area', 'part', 'count'] as const;

/** What a length is for real, and what was measured, as kept. */
function measuredOf(
  scale: unknown,
  kept: unknown,
): Pick<DocumentLayout, 'scale' | 'records'> {
  const records = namedOf<MeasureRecord>(kept, (item) => {
    const of = RECORDED.find((each) => each === item.of);
    if (!of || !isObject(item.values)) return null;
    const said = item.values;
    return {
      id: item.id as string,
      name: nameOf(item, 'Measurement'),
      of,
      unit: typeof item.unit === 'string' ? item.unit : 'px',
      values: Object.fromEntries(
        MEASURE_KEYS.flatMap((key) =>
          finite(said[key]) ? [[key, said[key]]] : [],
        ),
      ),
    };
  });
  return {
    ...(isObject(scale) &&
    finite(scale.pixels) &&
    scale.pixels > 0 &&
    finite(scale.length) &&
    scale.length > 0 &&
    typeof scale.unit === 'string' &&
    scale.unit.trim()
      ? {
          scale: {
            pixels: scale.pixels,
            length: scale.length,
            unit: scale.unit.trim(),
          },
        }
      : {}),
    ...(records.length ? { records } : {}),
  };
}

/** Things on paths as kept: a path, their ids and how they sit. */
function onPathOf(kept: unknown): Pick<DocumentLayout, 'onPath'> {
  const onPath = namedOf<ObjectsOnPath>(kept, (item) => {
    const ids = item.ids;
    const frame = item.frame;
    if (
      typeof item.path !== 'string' ||
      !Array.isArray(ids) ||
      !ids.length ||
      !ids.every((id) => typeof id === 'string') ||
      !isObject(frame) ||
      !finite(frame.width) ||
      !finite(frame.height)
    ) {
      return null;
    }
    const turns = Array.isArray(item.turns) ? item.turns : [];
    return {
      id: item.id as string,
      path: item.path,
      ids: ids as string[],
      start: finite(item.start) ? Math.min(100, Math.max(0, item.start)) : 0,
      rotate: item.rotate === true,
      align:
        item.align === 'top' || item.align === 'bottom' ? item.align : 'center',
      turns: (ids as string[]).map((_, i) =>
        finite(turns[i]) ? (turns[i] as number) : 0,
      ),
      frame: { width: frame.width, height: frame.height },
    };
  });
  return onPath.length ? { onPath } : {};
}

const BLEND_SPACINGS = ['smooth', 'steps', 'distance'];

const paceKept = (kept: Record<string, unknown>): Pick<LiveBlend, 'pace'> => {
  const pace = keptPace(
    Object.fromEntries(
      Object.entries(kept).flatMap(([key, own]) =>
        isObject(own) && finite(own.start) && finite(own.end)
          ? [[key, { start: own.start, end: own.end }]]
          : [],
      ),
    ),
  );
  return pace ? { pace } : {};
};

/** Live blends as kept: their ends, steps and spacing reading. */
function liveBlendsOf(kept: unknown): Pick<DocumentLayout, 'blends'> {
  const ids = (value: unknown) =>
    Array.isArray(value) && value.every((id) => typeof id === 'string')
      ? (value as string[])
      : null;
  const blends = namedOf<LiveBlend>(kept, (item) => {
    const steps = ids(item.steps);
    const spacing = item.spacing;
    const frame = item.frame;
    if (
      typeof item.from !== 'string' ||
      typeof item.to !== 'string' ||
      !steps ||
      !isObject(spacing) ||
      !BLEND_SPACINGS.includes(spacing.kind as string) ||
      !isObject(frame) ||
      !finite(frame.width) ||
      !finite(frame.height)
    ) {
      return null;
    }
    const n = (value: unknown, fallback: number) =>
      finite(value) ? value : fallback;
    return {
      id: item.id as string,
      from: item.from,
      to: item.to,
      steps,
      spacing:
        spacing.kind === 'steps'
          ? { kind: 'steps', count: n(spacing.count, 1) }
          : spacing.kind === 'distance'
            ? { kind: 'distance', every: n(spacing.every, 5) }
            : { kind: 'smooth' },
      ...(typeof item.spine === 'string' ? { spine: item.spine } : {}),
      ...(item.orient === 'path' ? { orient: 'path' as const } : {}),
      ...(isObject(item.pace) ? paceKept(item.pace) : {}),
      ...(item.gaps === true ? { gaps: true as const } : {}),
      frame: { width: frame.width, height: frame.height },
    };
  });
  return blends.length ? { blends } : {};
}

const SLICE_FORMATS = ['keep', 'jpeg', 'png', 'webp', 'avif', 'tiff', 'svg'];

/** The sizes slices save at, as kept: those that read. */
const sliceScalesKept = (scales: unknown): SliceScale[] =>
  Array.isArray(scales)
    ? scales.flatMap((each) =>
        isObject(each) &&
        finite(each.scale) &&
        each.scale > 0 &&
        typeof each.suffix === 'string' &&
        SLICE_FORMATS.includes(each.format as string)
          ? [
              {
                scale: each.scale,
                suffix: each.suffix,
                format: each.format as SliceScale['format'],
              },
            ]
          : [],
      )
    : [];

/** Slices as kept: a sound box or a layer's id; their sizes when they read. */
function slicesOf(
  kept: unknown,
  scales: unknown,
): Pick<DocumentLayout, 'slices' | 'sliceScales'> {
  const slices = namedOf<Slice>(kept, (item) => {
    const box = item.box;
    const name = nameOf(item, 'Slice');
    const own = sliceScalesKept(item.scales);
    const scales = own.length ? { scales: own } : {};
    const { room } = item;
    if (typeof item.of === 'string' && item.of) {
      return {
        id: item.id as string,
        name,
        of: item.of,
        ...(item.alone === true ? { alone: true } : {}),
        ...(isObject(room) &&
        finite(room.width) &&
        finite(room.height) &&
        room.width >= 1 &&
        room.height >= 1
          ? { room: { width: room.width, height: room.height } }
          : {}),
        ...scales,
      };
    }
    return isObject(box) &&
      finite(box.x) &&
      finite(box.y) &&
      finite(box.width) &&
      finite(box.height) &&
      box.width > 0 &&
      box.height > 0
      ? {
          id: item.id as string,
          name,
          box: { x: box.x, y: box.y, width: box.width, height: box.height },
          ...scales,
        }
      : null;
  });
  const sliceScales = sliceScalesKept(scales);
  return {
    ...(slices.length ? { slices } : {}),
    ...(sliceScales.length ? { sliceScales } : {}),
  };
}

/** Count groups as kept: their points that read. */
function countsOf(kept: unknown): Pick<DocumentLayout, 'counts'> {
  const counts = namedOf<CountGroup>(kept, (item) => ({
    id: item.id as string,
    name: nameOf(item, 'Count Group'),
    color: typeof item.color === 'string' ? item.color : '#ff0000',
    visible: item.visible !== false,
    marker: finite(item.marker) ? item.marker : 4,
    label: finite(item.label) ? item.label : 12,
    points: Array.isArray(item.points)
      ? item.points.flatMap((p) =>
          isObject(p) && finite(p.x) && finite(p.y) ? [{ x: p.x, y: p.y }] : [],
        )
      : [],
  }));
  return counts.length ? { counts } : {};
}

/** Color samples as kept: their places that read, and a size they can be. */
function samplesKept(kept: unknown): Pick<DocumentLayout, 'samples'> {
  if (!isObject(kept)) return {};
  const points = namedOf<ColorSamples['points'][number]>(
    kept.points,
    ({ id, x, y }) =>
      finite(x) && finite(y) ? { id: id as string, x, y } : null,
  );
  const size = finite(kept.size) ? sampleSizeOf(kept.size) : 1;
  return points.length || size !== 1 ? { samples: { points, size } } : {};
}

/** Views as kept: those that say where they look and how close. */
function viewsKept(kept: unknown): Pick<DocumentLayout, 'views'> {
  const views = namedOf<SavedView>(
    kept,
    ({ id, name, zoom, x, y, turn, flipped }) =>
      finite(zoom) && zoom > 0 && finite(x) && finite(y)
        ? {
            id: id as string,
            name: typeof name === 'string' && name ? name : 'View',
            zoom,
            x,
            y,
            ...(finite(turn) && turn ? { turn } : {}),
            ...(flipped === true ? { flipped } : {}),
          }
        : null,
  );
  return views.length ? { views } : {};
}

/** Color settings as kept, when any read. */
function colorOf(kept: unknown): Pick<DocumentLayout, 'color'> {
  const color = colorSettingsOf(kept);
  return color ? { color } : {};
}

/** Where the ground was, when it reads. */
const groundIn = (kept: unknown): Pick<DocumentLayout, 'ground'> =>
  isObject(kept) &&
  finite(kept.horizon) &&
  finite(kept.camera) &&
  kept.camera > 0
    ? { ground: { horizon: kept.horizon, camera: kept.camera } }
    : {};

/** A perspective grid as kept, when it reads. */
function perspectiveOf(kept: unknown): Pick<DocumentLayout, 'perspective'> {
  const grid = perspectiveGridOf(kept);
  if (!grid || !isObject(kept)) return {};
  return { perspective: { ...grid, visible: kept.visible === true } };
}

/** A record of `read` values by id, those that read. */
function byId<T>(
  kept: unknown,
  read: (value: unknown) => T | undefined,
): Record<string, T> {
  if (!isObject(kept)) return {};
  return Object.fromEntries(
    Object.entries(kept).flatMap(([id, value]) => {
      const made = read(value);
      return made === undefined ? [] : [[id, made]];
    }),
  );
}

/** Layer comps as kept: what they remember, the parts that read. */
function compsOf(kept: unknown): LayerComp[] {
  return namedOf<LayerComp>(kept, (item) => {
    const uses = isObject(item.uses) ? item.uses : {};
    return {
      id: item.id as string,
      name: nameOf(item, 'Layer comp'),
      ...(typeof item.comment === 'string' && item.comment
        ? { comment: item.comment }
        : {}),
      uses: {
        visibility: uses.visibility !== false,
        position: uses.position !== false,
        appearance: uses.appearance !== false,
      },
      visibility: byId(item.visibility, (value) =>
        typeof value === 'boolean' ? value : undefined,
      ),
      position: byId(item.position, (value) =>
        isObject(value) && finite(value.x) && finite(value.y)
          ? (value as Placement)
          : undefined,
      ),
      appearance: byId(item.appearance, (value) =>
        isObject(value) ? value : undefined,
      ),
      ...(item.whole === true ? { whole: true as const } : {}),
      ...(isObject(item.names)
        ? {
            names: byId(item.names, (value) =>
              typeof value === 'string' ? value : undefined,
            ),
          }
        : {}),
    };
  });
}

/** Variables and data sets as kept: variables of a known kind on a layer id, sets' values of the right kind for variables there are. */
function variablesOf(kept: unknown): DocumentVariables {
  if (!isObject(kept)) return {};
  const kinds = new Set(['visibility', 'text', 'picture']);
  const list = namedOf<DocumentVariable>(kept.list, (item) =>
    kinds.has(String(item.kind)) && typeof item.layer === 'string'
      ? {
          id: item.id as string,
          name: nameOf(item, 'variable'),
          kind: item.kind as DocumentVariable['kind'],
          layer: item.layer,
        }
      : null,
  );
  const kindOf = new Map(list.map((each) => [each.id, each.kind]));
  const sets = namedOf<DataSet>(kept.sets, (item) => ({
    id: item.id as string,
    name: nameOf(item, 'Data Set'),
    values: byId(item.values, (value) => value) as Record<
      string,
      string | boolean
    >,
  })).map((set) => ({
    ...set,
    values: Object.fromEntries(
      Object.entries(set.values).filter(([id, value]) => {
        const kind = kindOf.get(id);
        return (
          !!kind &&
          (typeof value === 'string' ||
            (kind === 'visibility' && typeof value === 'boolean'))
        );
      }),
    ),
  }));
  const named = typeof kept.named === 'string' && kindOf.has(kept.named);
  return { list, sets, ...(named ? { named: kept.named as string } : {}) };
}

/** Saved selections as kept: those that still read, under unique ids. */
function channelsOf(kept: unknown): SavedChannel[] {
  if (!Array.isArray(kept)) return [];
  const seen = new Set<string>();
  return kept.flatMap((channel) => {
    if (!isObject(channel)) return [];
    const { id, name } = channel;
    const area = normalizeArea(channel.area);
    if (typeof id !== 'string' || !id || seen.has(id) || !area) return [];
    seen.add(id);
    return [{ id, name: typeof name === 'string' ? name : 'Alpha', area }];
  });
}

/** What the selections came to, as kept: pixels, or those moved since. */
function picturesOf(kept: unknown): KeptPicture[] {
  if (!Array.isArray(kept)) return [];
  return kept.flatMap((each) => {
    if (!isObject(each) || typeof each.of !== 'string') return [];
    const shape = normalizeAreaShape(each.shape);
    if (!shape || !isAreaKept(areaOf(shape))) return [];
    return [{ of: each.of, shape }];
  });
}

const areaOf = (shape: AreaShape): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether a kept value is a step, as this version keeps them. */
export const isStep = (value: unknown): value is Step =>
  isObject(value) &&
  typeof value.id === 'string' &&
  typeof value.toolId === 'string' &&
  isObject(value.values) &&
  typeof value.enabled === 'boolean';

/** Whether a kept value is a layer (group), as this version keeps them. */
export const isGroup = (value: unknown): value is StepGroup =>
  isObject(value) &&
  typeof value.id === 'string' &&
  typeof value.name === 'string' &&
  typeof value.enabled === 'boolean';

/** Why a kept document of another version doesn't open. */
export const NEWER_VERSION =
  'It was saved by a newer version of the app. Update the app to open it.';
export const OLDER_VERSION =
  "It was saved by an earlier version of the app, which this one doesn't read.";

/** Whether reading failed because another version of the app wrote it. */
export const isOtherVersion = (error: unknown): error is Error =>
  error instanceof Error &&
  (error.message === NEWER_VERSION || error.message === OLDER_VERSION);

/**
 * A kept document as this version reads it: checked, with a selection that
 * exists. Throws when it is damaged or another version of the app wrote it.
 */
export function readDocument(kept: unknown): PhotoDocument {
  if (!isObject(kept) || !Number.isInteger(kept.version)) {
    throw new Error('The document is damaged.');
  }
  const version = kept.version as number;
  if (version > DOCUMENT_VERSION) throw new Error(NEWER_VERSION);
  if (version < DOCUMENT_VERSION) throw new Error(OLDER_VERSION);
  const document = kept;
  const { steps, groups, selection } = document;
  if (
    !Array.isArray(steps) ||
    !steps.every(isStep) ||
    !isObject(groups) ||
    !Object.values(groups).every(isGroup)
  ) {
    throw new Error('The document is damaged.');
  }
  const kinds = new Set(['source', 'output', 'step', 'group']);
  const picked =
    isObject(selection) && kinds.has(String(selection.kind))
      ? (selection as Selection)
      : ({ kind: 'output' } as const);
  const typedGroups = cleanParents(
    Object.fromEntries(
      Object.entries(groups as Record<string, StepGroup>).map(
        ([id, { parent, from: kept, ...group }]) => {
          const from = fromOf(kept);
          return [
            id,
            {
              ...group,
              // A parent that is not a layer's id is none.
              ...(typeof parent === 'string' ? { parent } : {}),
              ...(from ? { from } : {}),
            },
          ];
        },
      ),
    ),
  );
  // What is selected on the picture; documents kept before had none.
  const area = normalizeArea(document.area);
  return {
    steps,
    groups: typedGroups,
    selection: validSelection(picked, steps, typedGroups),
    ...(area ? { area } : {}),
    ...keptOf({
      channels: channelsOf(document.channels),
      drawn: picturesOf(document.drawn),
      library: libraryOf(document.library),
      layout: layoutOf(document.layout),
      comps: compsOf(document.comps),
      variables: variablesOf(document.variables),
    }),
  };
}
