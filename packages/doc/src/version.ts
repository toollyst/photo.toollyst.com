import {
  type Brush,
  CHARACTER_KEYS,
  colorSettingsOf,
  isUnit,
  normalizeArea,
  normalizeBrush,
  PARAGRAPH_KEYS,
  type Placement,
  perspectiveGridOf,
  runStyle,
} from '@photo/engine';
import { type CustomShape, readCustomShape } from './custom-shapes';
import type {
  CountGroup,
  DataSet,
  DocumentLayout,
  DocumentLibrary,
  DocumentVariable,
  DocumentVariables,
  FontFile,
  LayerComp,
  NamedStyle,
  PhotoDocument,
  PlacedGuide,
  SavedChannel,
  Selection,
  Slice,
  Step,
  StepGroup,
  Swatch,
} from './document';
import { keptOf, validSelection } from './edit';
import type { ScreenScale } from './export-settings';
import { lightOf } from './global-light';
import { graphicLook } from './graphic-style';
import type { LiveBlend } from './live-blend';
import type { ObjectsOnPath } from './objects-on-path';
import { cleanParents } from './read';

/*
 * A document kept outside the editor (a project file) carries the version
 * of its shape. Reading one brings it up to this version, a migration at a
 * time, so documents saved long ago still open with every layer editable.
 */

/** The shape of a document as this version of the app writes it. */
export const DOCUMENT_VERSION = 11;

/** A document as it is kept: its shape's version, then its steps and groups. */
export type SavedDocument = PhotoDocument & { version: number };

/**
 * Brings a kept document from the version it is keyed by to the next. Add
 * one here whenever the shape of steps or groups changes, and bump
 * DOCUMENT_VERSION.
 */
export type Migration = (
  document: Record<string, unknown>,
) => Record<string, unknown>;

export const MIGRATIONS: Record<number, Migration> = {
  // Tools, recipes and looks went (2026-10-19): a step is one engine layer
  // (`layer:<kind>`) and a group is a layer (a board). A tool's step is left
  // out; the steps of a recipe, a look or a tool's group come out of it.
  1: (document) => {
    if (!Array.isArray(document.steps)) return document;
    const groups = isObject(document.groups) ? document.groups : {};
    const boards = new Map<string, Record<string, unknown>>();
    for (const [id, group] of Object.entries(groups)) {
      if (!isObject(group) || group.board !== true) continue;
      const {
        presetId: _recipe,
        toolId: _tool,
        quick: _look,
        strength: _strength,
        parentId: _parent,
        ...kept
      } = group;
      boards.set(id, kept);
    }
    const steps = document.steps.flatMap((step) => {
      // A damaged step stays, so reading the document fails as before.
      if (!isObject(step) || typeof step.toolId !== 'string') return [step];
      if (!step.toolId.startsWith('layer:')) return [];
      const { knobs: _pins, groupId, ...kept } = step;
      return [
        typeof groupId === 'string' && boards.has(groupId)
          ? { ...kept, groupId }
          : kept,
      ];
    });
    const held = new Set(steps.map((step) => step.groupId));
    return {
      ...document,
      steps,
      groups: Object.fromEntries([...boards].filter(([id]) => held.has(id))),
    };
  },
  // Outlines got their ends (2026-10-19), round to begin with as a line's
  // and a path's always were. A shape's other outlines had flat ends (its
  // dashes show them): they keep them.
  2: (document) => {
    if (!Array.isArray(document.steps)) return document;
    return {
      ...document,
      steps: document.steps.map((step) =>
        isObject(step) &&
        step.toolId === 'layer:shape' &&
        isObject(step.values) &&
        step.values.shape !== 'line' &&
        !('cap' in step.values)
          ? { ...step, values: { ...step.values, cap: 'butt' } }
          : step,
      ),
    };
  },
  // Selections can be saved by name (2026-10-19): none were before.
  3: (document) => document,
  // Layers can hold layers (2026-10-19, `StepGroup.parent`): none did
  // before. An older app would read one as layers side by side.
  4: (document) => document,
  // Swatches and named text styles (2026-10-19, `library`, and text's
  // `runs`), guides, grid, units and resolution (`layout`) and layer comps
  // (`comps`): none were before. An older app would leave them out.
  5: (document) => document,
  // Layer style effects got their blend modes (2026-10-20), Photoshop's
  // to begin with (a shadow multiplies, a glow screens). They were drawn
  // normally before: the ones on in steps, comps and graphic styles keep
  // that.
  6: (document) => {
    const steps = Array.isArray(document.steps)
      ? document.steps.map((step) =>
          isObject(step) && isObject(step.values)
            ? { ...step, values: drawnNormally(step.values) }
            : step,
        )
      : document.steps;
    const comps = Array.isArray(document.comps)
      ? document.comps.map((comp) =>
          isObject(comp) && isObject(comp.appearance)
            ? {
                ...comp,
                appearance: Object.fromEntries(
                  Object.entries(comp.appearance).map(([id, look]) => [
                    id,
                    isObject(look) ? drawnNormally(look) : look,
                  ]),
                ),
              }
            : comp,
        )
      : document.comps;
    const library = isObject(document.library) ? document.library : null;
    const graphicStyles =
      library && Array.isArray(library.graphicStyles)
        ? library.graphicStyles.map((named) =>
            isObject(named) && isObject(named.style)
              ? { ...named, style: drawnNormally(named.style) }
              : named,
          )
        : null;
    return {
      ...document,
      steps,
      ...(comps === undefined ? {} : { comps }),
      ...(library && graphicStyles
        ? { library: { ...library, graphicStyles } }
        : {}),
    };
  },
  // Variables and data sets (2026-10-20, `variables`) and the Count tool's
  // marks (`layout.counts`), slices (`layout.slices`): none were before.
  // An older app would leave them out.
  7: (document) => document,
  // Font files the photo holds (2026-10-20, `library.fonts`, text's
  // `a:<id>` fonts): none were before.
  8: (document) => document,
  // Polygons and stars round their corners (2026-10-21, a shape's
  // `radius`): one kept from when it was a rectangle drew sharp before.
  9: (document) => {
    if (!Array.isArray(document.steps)) return document;
    return {
      ...document,
      steps: document.steps.map((step) =>
        isObject(step) &&
        step.toolId === 'layer:shape' &&
        isObject(step.values) &&
        (step.values.shape === 'polygon' || step.values.shape === 'star') &&
        step.values.radius
          ? { ...step, values: { ...step.values, radius: 0 } }
          : step,
      ),
    };
  },
  // Justified lines close their spaces to fit a word more (2026-10-21,
  // Photoshop's least word spacing, 80%). Text justified before kept its
  // spaces whole: it keeps its lines.
  10: (document) => {
    if (!Array.isArray(document.steps)) return document;
    const justified = (value: unknown) =>
      typeof value === 'string' && value.startsWith('justify');
    return {
      ...document,
      steps: document.steps.map((step) =>
        isObject(step) &&
        step.toolId === 'layer:text' &&
        isObject(step.values) &&
        !('wordSpacingMin' in step.values) &&
        (justified(step.values.align) ||
          (Array.isArray(step.values.runs) &&
            step.values.runs.some(
              (run) => isObject(run) && justified(run.align),
            )))
          ? { ...step, values: { ...step.values, wordSpacingMin: 100 } }
          : step,
      ),
    };
  },
};

/** The layer style effects that are on, with the blend they were drawn with before they had one. */
const OLD_BLENDS = [
  ['styleShadow', 'styleShadowBlend'],
  ['styleGlow', 'styleGlowBlend'],
  ['styleInnerShadow', 'styleInnerShadowBlend'],
  ['styleInnerGlow', 'styleInnerGlowBlend'],
] as const;

function drawnNormally(values: Record<string, unknown>) {
  const kept = OLD_BLENDS.filter(
    ([on, blend]) => values[on] === true && !(blend in values),
  );
  return kept.length
    ? {
        ...values,
        ...Object.fromEntries(kept.map(([, blend]) => [blend, 'source-over'])),
      }
    : values;
}

/** The document as it is kept: a copy, with this version. */
export const savedDocument = (document: PhotoDocument): SavedDocument => ({
  version: DOCUMENT_VERSION,
  steps: structuredClone(document.steps),
  groups: structuredClone(document.groups),
  selection: structuredClone(document.selection),
  ...structuredClone(keptOf(document)),
});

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
    return [made];
  });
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
          ...(typeof item.group === 'string' && item.group
            ? { group: item.group }
            : {}),
        }
      : null,
  );
  const styles = (list: unknown, paragraph: boolean) =>
    namedOf<NamedStyle<Record<string, unknown>>>(list, (item) => {
      const all = runStyle(item.style) as Record<string, unknown>;
      const style = Object.fromEntries(
        Object.entries(all).filter(([key]) =>
          paragraph ? PARAGRAPH.has(key) : CHARACTER.has(key),
        ),
      );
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
  const grid = kept.grid;
  const ppi = kept.ppi;
  return {
    ...(guides.length ? { guides } : {}),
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
    ...perspectiveOf(kept.perspective),
    ...colorOf(kept.color),
    ...countsOf(kept.counts),
    ...slicesOf(kept.slices, kept.sliceScales),
    ...lightOf(kept.light),
    ...liveBlendsOf(kept.blends),
    ...onPathOf(kept.onPath),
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
      frame: { width: frame.width, height: frame.height },
    };
  });
  return blends.length ? { blends } : {};
}

const SLICE_FORMATS = ['keep', 'jpeg', 'png', 'webp', 'avif', 'tiff'];

/** Slices as kept: a sound box or a layer's id; their sizes when they read. */
function slicesOf(
  kept: unknown,
  scales: unknown,
): Pick<DocumentLayout, 'slices' | 'sliceScales'> {
  const slices = namedOf<Slice>(kept, (item) => {
    const box = item.box;
    const name = nameOf(item, 'Slice');
    if (typeof item.of === 'string' && item.of) {
      return {
        id: item.id as string,
        name,
        of: item.of,
        ...(item.alone === true ? { alone: true } : {}),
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
        }
      : null;
  });
  const sliceScales = Array.isArray(scales)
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
                format: each.format as ScreenScale['format'],
              },
            ]
          : [],
      )
    : [];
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

/** Color settings as kept, when any read. */
function colorOf(kept: unknown): Pick<DocumentLayout, 'color'> {
  const color = colorSettingsOf(kept);
  return color ? { color } : {};
}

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
        return kind === 'visibility'
          ? typeof value === 'boolean'
          : !!kind && typeof value === 'string';
      }),
    ),
  }));
  return { list, sets };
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

/**
 * A kept document as this version reads it: migrated from its version,
 * checked, with a selection that exists. Throws when it is damaged or was
 * written by a newer version of the app.
 */
export function readDocument(
  kept: unknown,
  {
    migrations = MIGRATIONS,
    current = DOCUMENT_VERSION,
  }: { migrations?: Record<number, Migration>; current?: number } = {},
): PhotoDocument {
  if (!isObject(kept) || !Number.isInteger(kept.version)) {
    throw new Error('The document is damaged.');
  }
  let document = kept;
  let version = kept.version as number;
  if (version > current) {
    throw new Error(
      'It was saved by a newer version of the app. Update the app to open it.',
    );
  }
  while (version < current) {
    const migrate = migrations[version];
    if (!migrate) throw new Error('The document is damaged.');
    document = migrate(document);
    version += 1;
  }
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
        ([id, { parent, ...group }]) =>
          // A parent that is not a layer's id is none.
          [id, typeof parent === 'string' ? { ...group, parent } : group],
      ),
    ),
  );
  return {
    steps,
    groups: typedGroups,
    selection: validSelection(picked, steps, typedGroups),
    ...keptOf({
      channels: channelsOf(document.channels),
      library: libraryOf(document.library),
      layout: layoutOf(document.layout),
      comps: compsOf(document.comps),
      variables: variablesOf(document.variables),
    }),
  };
}
