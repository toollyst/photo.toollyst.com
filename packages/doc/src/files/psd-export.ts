import {
  type AreaJob,
  type BlendIf,
  blendIfOf,
  FULL_PLACEMENT,
  isStyled,
  knockoutOf,
  type LayerStyle,
  layerKindOf,
  layerStyle,
  listedStyle,
  movesPicture,
  type Placement,
  pictureMap,
  type Rect,
  type Size,
  styleValues,
} from '@photo/engine';
import { stepName } from '@photo/engine-tools';

import { areaJob } from '../area/area';
import type { LayerMark, PhotoDocument, Step, StepGroup } from '../document';
import { toolName } from '../edit';
import { aloneJobs, fromBelow, jobOf } from '../jobs';
import { laidBlends } from '../layers/laid-blend';
import {
  BOARD_TOOL,
  groupSpan,
  groupSteps,
  isStepOn,
  ownStepOf,
  parentOf,
  stepRows,
  zoneSpans,
} from '../read';
import { type BakePlan, drawsOnTop } from '../retouch/bake';
import { adjustmentToPsd, type PsdAdjustment } from './psd-adjust';
import { smartFiltersToPsd } from './psd-filters';
import { shapeToPsd } from './psd-shape';

/*
 * A photo as a Photoshop file (F4a): what the render worker draws for each
 * of its layers, as bakes (`renderEngine.bake`: drawn on a clear picture,
 * cut to what was drawn). At the bottom the picture under every layer (the
 * photo after its crops and resizes), then a layer of the file for each
 * layer here: a board or a layer of its own drawn alone with its masks and
 * clips, its opacity, blend, visibility and layer style kept apart as the
 * file's (the style as layer effects, `psd-style.ts`). What
 * changes everything under it has no pixels of its own: an adjustment the
 * file can say (`adjustmentToPsd`), alone or on an adjustment layer of its
 * own with nothing but how it mixes, goes in as the file's adjustment
 * layer; any other goes in as the picture up to it, so the file looks the
 * same.
 * A layer with layers in it is a group of the file (a folder) holding
 * them, when the file can say how it mixes (its opacity, blend and
 * visibility, no mask or style) and all on it draws on top; otherwise it
 * is one layer, drawn whole. And the whole picture once more, as the
 * file's composite.
 */

/** One layer of the file: how to draw it, and how it mixes. */
export type PsdExportLayer = {
  name: string;
  /** 0–100. */
  opacity: number;
  /** The engine's blend mode (`blendToPsd` names Photoshop's). */
  blend: string;
  hidden: boolean;
  /** The color it is marked with in the layers' list. */
  mark?: LayerMark;
  /** A group listed without what is in it. */
  folded?: true;
  /** Its layer style, for the file's layer effects (`styleToPsd`). */
  style?: LayerStyle;
  /** Its Blend If, for the file's blending ranges (`blendIfToPsd`). */
  blendIf?: BlendIf;
  /** It knocks out (the file says only whether). */
  knockout?: boolean;
  /** Painted only on the layer under it (the file's clipping group). */
  clipping?: true;
  /** How to draw it, alone; a group's is its layers drawn whole. */
  plan: BakePlan;
  /** A group of the file (a folder): its layers, bottom first. */
  children?: PsdExportLayer[];
  /** An adjustment layer of the file: drawn by Photoshop, not baked. */
  adjustment?: PsdAdjustment;
  /** The shape or path it holds, for the file's shape layer (`shapeToPsd`) over its pixels. */
  shape?: Step;
  /** A moved layer as the file's smart object, over its pixels. */
  smart?: PsdExportSmart;
};

/**
 * A layer moved as a whole (its transform) as a smart object of the file:
 * what is on it drawn unmoved and plain, for the file the smart object
 * holds, and where that goes (`smartCrop`, `smartCorners`).
 */
export type PsdExportSmart = {
  /** What is on it, unmoved, with nothing of how it mixes. */
  plan: BakePlan;
  placement: Placement;
  /** The part of what is on it its box shows, 0–1 of the picture. */
  source: Rect;
  /**
   * Filter layers over it, first applied first: the file's smart filters
   * (`smartFiltersToPsd` with the picture's size).
   */
  filters?: Step[];
};

export type PsdExportPlan = {
  /** Bottom first: the picture under every layer, then each layer. */
  layers: PsdExportLayer[];
  /** Everything drawn together. */
  composite: BakePlan;
  /** The saved selections, as the file's alpha channels. */
  channels: { name: string; area: AreaJob }[];
};

/** How a layer mixes, as its values hold it. */
const mixOf = (step: Step) => ({
  opacity: typeof step.values.opacity === 'number' ? step.values.opacity : 100,
  blend:
    typeof step.values.blend === 'string' ? step.values.blend : 'source-over',
});

/** What the layers' list says of a layer or a step. */
const listedOf = ({ mark }: Pick<Step, 'mark'>) => (mark ? { mark } : {});

/**
 * The photo with `step` drawn at full strength and plain: how it mixes
 * and its style go in the file, for Photoshop to apply once.
 */
const plain = (photo: PhotoDocument, step: Step): PhotoDocument => ({
  ...photo,
  steps: photo.steps.map((each) =>
    each.id === step.id
      ? {
          ...each,
          values: {
            ...each.values,
            opacity: 100,
            blend: 'source-over',
            // A pattern overlay stays in the pixels: the file has no
            // pattern to name, and it changes no shape the rest follow.
            ...(isStyled(each.values)
              ? {
                  // Pattern strokes too.
                  ...styleValues({ stroke: patternStrokes(each.values) }),
                  stylePattern: each.values.stylePattern,
                  // Its Fill is the file's too.
                  styleFill: 100,
                }
              : {}),
            styleBlendIf: false,
            styleKnockout: 'none',
            styleInside: false,
          },
        }
      : each,
  ),
});

/** A layer's strokes in a pattern: the file has none to name. */
const patternStrokes = (values: Record<string, unknown>) =>
  layerStyle(values)?.stroke?.filter(({ pattern }) => pattern);

/** A layer's style as the file's effects, the hidden ones too: all but the pattern overlay and pattern strokes, drawn in. */
function fileStyle(values: Record<string, unknown>): LayerStyle | null {
  const { patternOverlay: _drawn, stroke, ...rest } = listedStyle(values);
  const lines = stroke?.filter(({ pattern }) => !pattern);
  const kept = {
    ...Object.fromEntries(
      Object.entries(rest).filter(([, effect]) => effect !== undefined),
    ),
    ...(lines?.length ? { stroke: lines } : {}),
  };
  const { hidden: _, ...effects } = kept as LayerStyle;
  return Object.keys(effects).length ? kept : null;
}

/**
 * The part of a smart object's drawing (`drawn`, pixels of the picture
 * `frame`) its box shows: the picture the file holds. Null when none.
 */
export function smartCrop(
  smart: PsdExportSmart,
  frame: Size,
  drawn: Rect,
): Rect | null {
  const { source } = smart;
  const x = Math.max(drawn.x, Math.round(source.x * frame.width));
  const y = Math.max(drawn.y, Math.round(source.y * frame.height));
  const right = Math.min(
    drawn.x + drawn.width,
    Math.round((source.x + source.width) * frame.width),
  );
  const bottom = Math.min(
    drawn.y + drawn.height,
    Math.round((source.y + source.height) * frame.height),
  );
  return right > x && bottom > y
    ? { x, y, width: right - x, height: bottom - y }
    : null;
}

/**
 * Where the corners of `crop` (pixels of what is on the layer, unmoved)
 * land in the picture `frame`: the smart object's transform, in pixels,
 * top left first and clockwise.
 */
export function smartCorners(
  smart: PsdExportSmart,
  frame: Size,
  crop: Rect,
): number[] {
  const { source } = smart;
  const map = pictureMap(smart.placement, frame);
  const at = (x: number, y: number) =>
    map(
      (x / frame.width - source.x) / source.width,
      (y / frame.height - source.y) / source.height,
    );
  const right = crop.x + crop.width;
  const bottom = crop.y + crop.height;
  return [
    ...at(crop.x, crop.y),
    ...at(right, crop.y),
    ...at(right, bottom),
    ...at(crop.x, bottom),
  ];
}

/** What the render worker draws for each layer of a Photoshop file of the photo. */
export function psdExportPlan(photo: PhotoDocument): PsdExportPlan {
  const under = (end: number) =>
    photo.steps.slice(0, end).map((step) => jobOf(photo, step));
  /** The picture with every step before `end`. */
  const upTo = (end: number): BakePlan => ({
    under: under(end),
    draw: [],
    clear: false,
  });
  const laid = laidBlends(photo);
  /** `mixOf`, a layer by the blend of the only thing on it. */
  const laidOf = (step: Step) => {
    const blend = step.toolId === BOARD_TOOL && laid.get(step.groupId ?? '');
    return { ...mixOf(step), ...(blend ? { blend } : {}) };
  };
  const [start, end] = zoneSpans(photo).layer;
  const layers: PsdExportLayer[] = [
    {
      name: 'Background',
      opacity: 100,
      blend: 'source-over',
      hidden: false,
      plan: upTo(start),
    },
  ];
  /**
   * A layer of the file drawing `id` alone. `own` is the step holding how
   * it mixes (a board's own step, a manual layer) when `mixes`; a tool's
   * layers keep how they mix in their pixels. In a group of the file
   * (`folder`), only the layers inside that one hide it.
   */
  const alone = (
    id: string,
    own: Step,
    name: string,
    at: number,
    mixes: boolean,
    folder?: string,
  ): PsdExportLayer => {
    const style = mixes ? fileStyle(own.values) : null;
    const blendIf = mixes ? blendIfOf(own.values) : null;
    return {
      name,
      ...(mixes ? laidOf(own) : { opacity: 100, blend: 'source-over' }),
      ...listedOf(photo.groups[id] ?? own),
      hidden: !isStepOn(photo, own, folder),
      ...(style ? { style } : {}),
      ...(blendIf ? { blendIf } : {}),
      ...(mixes && knockoutOf(own.values) ? { knockout: true } : {}),
      plan: {
        under: under(at),
        draw: aloneJobs(mixes ? plain(photo, own) : photo, id),
        clear: true,
      },
    };
  };
  /** A layer (a board) of the file: a group of it, or one layer. */
  const board = (group: StepGroup, at: number): PsdExportLayer | null => {
    const own = ownStepOf(photo, group.id);
    if (!own) return null;
    const layer = alone(
      group.id,
      own,
      group.name,
      at,
      true,
      parentOf(photo.groups, group.id),
    );
    if (!folds(group, own)) {
      const shape = shapeOn(group, own);
      if (shape) return { ...layer, shape };
      const smart = smartOn(group, own, at) ?? filteredOn(group, own);
      return smart ? { ...layer, smart } : layer;
    }
    const span = groupSpan(photo, group.id);
    if (!span) return layer;
    const children: PsdExportLayer[] = [];
    for (const row of stepRows(photo, span.start + 1, span.end + 1, group.id)) {
      const child =
        row.kind === 'group'
          ? board(row.group, row.start)
          : alone(
              row.step.id,
              row.step,
              stepName(row.step) ?? toolName(row.step.toolId),
              row.index,
              !!layerKindOf(row.step.toolId),
              group.id,
            );
      if (!child) continue;
      children.push(child);
      const on = row.kind === 'group' ? ownStepOf(photo, row.group.id) : null;
      if (!on?.values.styleInside) continue;
      // Photoshop's clipping group: one at the bottom, all over it kept inside.
      for (const each of children.slice(1)) each.clipping = true;
    }
    // A folder hides itself; the rest of how it mixes is its own.
    return {
      ...layer,
      hidden: group.enabled === false,
      ...(group.folded ? { folded: true as const } : {}),
      children,
    };
  };
  /**
   * The one shape or path on a layer that the file can say as a shape
   * layer: at full strength, the layer with no mask of its own and not
   * moved as a whole.
   */
  const shapeOn = (group: StepGroup, own: Step): Step | undefined => {
    const on = groupSteps(photo, group.id).filter((step) => step !== own);
    const [step] = on;
    const placement = own.values.placement as Placement | undefined;
    return on.length === 1 &&
      step.groupId === group.id &&
      step.enabled !== false &&
      mixOf(step).opacity === 100 &&
      (mixOf(step).blend === 'source-over' || laid.has(step.id)) &&
      (own.values.mask ?? 'none') === 'none' &&
      !(
        placement &&
        movesPicture(placement, own.values.source as Rect | undefined)
      ) &&
      shapeToPsd(step, { width: 1, height: 1 })
      ? step
      : undefined;
  };
  /**
   * A layer moved as a whole as the file's smart object: unbent by a warp
   * (the file's warps are Photoshop's own meshes), with no mask, and no
   * part of its style drawn in its pixels, so Photoshop drawing the smart
   * object again draws it the same.
   */
  const smartOn = (
    group: StepGroup,
    own: Step,
    at: number,
  ): PsdExportSmart | undefined => {
    const placement = own.values.placement as Placement | undefined;
    const source = (own.values.source as Rect | undefined) ?? {
      x: 0,
      y: 0,
      width: 1,
      height: 1,
    };
    const style = layerStyle(own.values);
    if (
      !placement ||
      !movesPicture(placement, source) ||
      placement.warp ||
      // Painted on once it was moved: the file's object is what is under that.
      groupSteps(photo, group.id).some((step) => step.onShown) ||
      (own.values.mask ?? 'none') !== 'none' ||
      style?.patternOverlay ||
      patternStrokes(own.values)?.length
    ) {
      return undefined;
    }
    const flat = plain(photo, own);
    const unmoved: PhotoDocument = {
      ...flat,
      steps: flat.steps.map((step) => {
        if (step.id !== own.id) return step;
        const { source: _part, ...values } = step.values;
        return { ...step, values: { ...values, placement: FULL_PLACEMENT } };
      }),
    };
    return {
      plan: {
        under: under(at),
        draw: aloneJobs(unmoved, group.id),
        clear: true,
      },
      placement,
      source,
    };
  };
  /**
   * A layer holding a layer moved as a whole, with filter layers over it
   * and nothing else: the file's smart object with smart filters, as a
   * smart object's filters come in. The layer placed in it mixes plainly,
   * and the filters are ones the file can say.
   */
  const filteredOn = (
    group: StepGroup,
    own: Step,
  ): PsdExportSmart | undefined => {
    const span = groupSpan(photo, group.id);
    if (!span) return undefined;
    const [first, ...rest] = stepRows(
      photo,
      span.start + 1,
      span.end + 1,
      group.id,
    );
    const filters = rest.flatMap((row) =>
      row.kind === 'step' ? [row.step] : [],
    );
    const placement = own.values.placement as Placement | undefined;
    const style = layerStyle(own.values);
    if (
      first?.kind !== 'group' ||
      !filters.length ||
      filters.length !== rest.length ||
      fromBelow(group) ||
      (own.values.mask ?? 'none') !== 'none' ||
      style?.patternOverlay ||
      patternStrokes(own.values)?.length ||
      (placement &&
        movesPicture(placement, own.values.source as Rect | undefined)) ||
      // Read as if the picture were square: the shares read back the same at any size.
      !smartFiltersToPsd(filters, { width: 1000, height: 1000 })
    ) {
      return undefined;
    }
    const inner = first.group;
    const placed = ownStepOf(photo, inner.id);
    if (
      !placed ||
      inner.enabled === false ||
      fromBelow(inner) ||
      mixOf(placed).opacity !== 100 ||
      mixOf(placed).blend !== 'source-over' ||
      isStyled(placed.values) ||
      blendIfOf(placed.values) ||
      knockoutOf(placed.values)
    ) {
      return undefined;
    }
    const smart = smartOn(inner, placed, first.start);
    return smart && { ...smart, filters };
  };
  /**
   * Whether a layer is a group of the file: it has several things or layers in it, says how
   * it mixes as a folder can, and all on it draws on top.
   */
  const folds = (group: StepGroup, own: Step) => {
    const steps = groupSteps(photo, group.id);
    const nests =
      steps.some((step) => step.groupId !== group.id) ||
      steps.filter((step) => step.toolId !== BOARD_TOOL).length > 1;
    const placement = own.values.placement as Placement | undefined;
    return (
      nests &&
      !fromBelow(group) &&
      (own.values.mask ?? 'none') === 'none' &&
      !isStyled(own.values) &&
      !blendIfOf(own.values) &&
      (!placement ||
        !movesPicture(placement, own.values.source as Rect | undefined)) &&
      // What is on it draws on top; no layer in it changes what is under it.
      steps.every(
        (step) =>
          step.groupId !== group.id ||
          step.toolId === BOARD_TOOL ||
          drawsOnTop(step),
      ) &&
      !steps.some((step) => fromBelow(photo.groups[step.groupId ?? '']))
    );
  };
  /** A step's adjustment as the file's, when it says one and has no mask. */
  const fileAdjustment = (step: Step) =>
    (step.values.mask ?? 'none') === 'none'
      ? adjustmentToPsd(step.toolId, step.values)
      : null;
  /**
   * An adjustment layer here (a layer starting from what is under it) as
   * the file's adjustment layer: one adjustment on it, at full strength,
   * and only an opacity, blend and visibility of its own.
   */
  const adjustmentLayer = (group: StepGroup): PsdExportLayer | null => {
    if (!group.board || !group.adjusts || group.passThrough) return null;
    const own = ownStepOf(photo, group.id);
    if (!own) return null;
    const on = groupSteps(photo, group.id).filter((step) => step !== own);
    const [step] = on;
    const placement = own.values.placement as Placement | undefined;
    if (
      on.length !== 1 ||
      step.groupId !== group.id ||
      step.enabled === false ||
      mixOf(step).opacity !== 100 ||
      mixOf(step).blend !== 'source-over' ||
      (own.values.mask ?? 'none') !== 'none' ||
      isStyled(own.values) ||
      blendIfOf(own.values) ||
      knockoutOf(own.values) ||
      (placement &&
        movesPicture(placement, own.values.source as Rect | undefined))
    ) {
      return null;
    }
    const adjustment = fileAdjustment(step);
    return adjustment
      ? {
          name: group.name,
          ...mixOf(own),
          ...listedOf(group),
          hidden: !isStepOn(photo, own),
          adjustment,
          plan: upTo(start),
        }
      : null;
  };
  for (const row of stepRows(photo, start, end)) {
    if (row.kind === 'group') {
      const { group } = row;
      const made =
        group.board && !fromBelow(group)
          ? board(group, row.start)
          : adjustmentLayer(group);
      if (made) layers.push(made);
      else if (group.enabled) {
        layers.push({
          name: group.name,
          opacity: 100,
          blend: 'source-over',
          hidden: false,
          plan: upTo(row.end + 1),
        });
      }
      continue;
    }
    const { step } = row;
    const name = stepName(step) ?? toolName(step.toolId);
    const adjustment =
      !drawsOnTop(step) && layerKindOf(step.toolId)
        ? fileAdjustment(step)
        : null;
    if (drawsOnTop(step)) {
      layers.push(
        alone(step.id, step, name, row.index, !!layerKindOf(step.toolId)),
      );
    } else if (adjustment) {
      layers.push({
        name,
        ...mixOf(step),
        ...listedOf(step),
        hidden: !isStepOn(photo, step),
        adjustment,
        plan: upTo(row.index),
      });
    } else if (isStepOn(photo, step)) {
      layers.push({
        name,
        opacity: 100,
        blend: 'source-over',
        hidden: false,
        plan: upTo(row.index + 1),
      });
    }
  }
  const channels = (photo.channels ?? []).flatMap((channel) => {
    const area = areaJob(photo, channel.area);
    return area ? [{ name: channel.name, area }] : [];
  });
  return { layers, composite: upTo(end), channels };
}
