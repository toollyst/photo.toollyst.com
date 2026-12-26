import {
  type Area,
  type AreaShape,
  type FormValues,
  getLayerSpec,
  isAreaKept,
  isMaskable,
  type Line,
  layerKindOf,
  normalizeArea,
  type PathData,
  type Rect,
  type Stroke,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import {
  type AreaMask,
  areaAsked,
  areaJob,
  areaMaskFor,
  maskValues,
  unseenBy,
} from './area';
import { areaBox } from './area-box';
import { widened } from './area-margin';
import type { UseOn } from './area-uses';
import { maskStepOf } from './clip';
import type { PhotoDocument, Step } from './document';
import { type Edit, toolStep } from './edit';
import { insertStep } from './edits';
import { type FlowReads, guarded } from './flow-reads';
import type { Flow, PhotoPorts, Prepared } from './flows';
import { maskPixels, WHOLE } from './mask-pixels';
import { ownIndex, ownStep } from './own';
import { BOARD_TOOL, isStepLocked, stepIndex } from './read';
import { isRetouchStep } from './retouch';
import { stepLayers } from './step-layers';

/*
 * What is done with a selection where `areaUses` says: what is there
 * erased (filled from around it on the photo, hidden on a layer), all but
 * it taken away, or corrected there alone. The selection stays, and what is
 * put in under what it looks at is said to be none of it (`unseenBy`), so
 * it is the same selection after.
 */

type Ports = Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>;

/** Photoshop fills at most half of a picture from the rest of it, and so does the layer (`inpaint`). */
const MOST = 0.5;

/** The mask a layer has as an area drawing the same: `none` for no mask, null for one a brightness makes. */
export function maskAsArea(
  props: Readonly<Record<string, unknown>>,
): Area | 'none' | null {
  const invert = props.maskInvert === true;
  const feather = Number(props.maskFeather) || 0;
  const of = (shape: AreaShape, soft = feather): Area => ({
    parts: [{ op: 'add', shape }],
    feather: soft,
    invert,
  });
  switch (props.mask) {
    case 'rect':
    case 'ellipse':
      return of({ kind: props.mask, rect: props.maskArea as Rect });
    case 'linear':
      // Soft already: it takes no edge of its own.
      return of({ kind: 'linear', line: props.maskLine as Line }, 0);
    case 'path':
      return of({ kind: 'lasso', path: props.maskPath as PathData });
    case 'brush':
      return of({ kind: 'paint', strokes: props.maskStrokes as Stroke[] });
    case 'pixels':
      return of(maskPixels(props));
    case 'subject':
      return of({ kind: 'subject' });
    case 'background':
      return of({
        kind: 'area',
        area: {
          parts: [{ op: 'add', shape: { kind: 'subject' } }],
          feather: 0,
          invert: true,
        },
      });
    case 'layer':
      return props.maskLuminance
        ? null
        : of({ kind: 'layer', id: props.maskLayer as string });
    case 'area': {
      const area = normalizeArea(props.maskSelection);
      if (!area) return 'none';
      return feather || invert ? of({ kind: 'area', area }) : area;
    }
    default:
      return 'none';
  }
}

/** Whether nothing was done to an area's shapes as a whole, so another can follow them. */
const isPlain = (area: Area) =>
  !area.feather && !area.invert && !area.modify?.length;

/** `mask` with `shape` taken from it, or kept of it alone: its soft edge is let through as it is. */
function changedBy(
  mask: Area | 'none',
  op: 'subtract' | 'intersect',
  shape: AreaShape,
): Area {
  if (mask === 'none') {
    return {
      parts: [{ op: 'add', shape }],
      feather: 0,
      invert: op === 'subtract',
    };
  }
  return {
    parts: [
      ...(isPlain(mask)
        ? mask.parts
        : [
            {
              op: 'add' as const,
              shape: { kind: 'area' as const, area: mask },
            },
          ]),
      { op, shape },
    ],
    feather: 0,
    invert: false,
  };
}

/** The selection as a shape to keep: its shapes, at once, or pixels drawn of what it looks at. */
async function selectedShape(
  photo: PhotoDocument,
  ports: Pick<Ports, 'maskAsset' | 'frame'>,
): Promise<{ shape: AreaShape; assets: string[] } | null> {
  const { area } = photo;
  if (!area) return null;
  if (isAreaKept(area)) {
    const { decontaminate: _, ...shapes } = area;
    return areaBox(area, ports.frame)
      ? { shape: { kind: 'area', area: shapes }, assets: [] }
      : null;
  }
  const job = areaJob(photo, area);
  const pixels = job ? await ports.maskAsset(job) : null;
  return (
    pixels && {
      shape: {
        kind: 'pixels',
        asset: pixels.assetId,
        ...(pixels.bounds ? { bounds: pixels.bounds } : {}),
      },
      assets: [pixels.assetId],
    }
  );
}

/** What was made of the selection when it was pressed, on the photo as it is by then: whatever is selected meanwhile, while what it looked at is as it was. */
function asAsked<R>(
  photo: PhotoDocument,
  make: Prepared<R>['make'],
  assets: string[],
  reads: Pick<FlowReads, 'also'> = {},
): Prepared<R> {
  const looked = photo.area ? areaAsked(photo, photo.area) : () => [];
  return guarded(
    photo,
    { also: (now) => [looked(now), reads.also?.(now) ?? null] },
    make,
    assets,
  );
}

/** The step a use goes right over, by id, so it is found again once other steps came; null for the bottom. */
const anchorOf = (photo: PhotoDocument, { index }: UseOn) =>
  photo.steps[index - 1]?.id ?? null;

/** Where a use goes by now: over its anchor, and over the retouching since, one over another; null when that is gone. */
function indexNow(
  photo: PhotoDocument,
  anchor: string | null,
  retouch: boolean,
): number | null {
  let at = anchor === null ? 0 : stepIndex(photo, anchor) + 1;
  if (anchor !== null && !at) return null;
  const { steps } = photo;
  while (
    retouch &&
    steps[at] &&
    !steps[at].groupId &&
    isRetouchStep(steps[at])
  ) {
    at++;
  }
  return at;
}

/** A step put in at `index`, on no layer, as an edit that leaves the selection what it was. */
function laidIn(
  photo: PhotoDocument,
  choice: { toolId: string; values: FormValues; index: number },
  { label, pick, others }: { label: string; pick: boolean; others: string[] },
): Edit<string> | null {
  const made = insertStep(
    { ...photo, selection: { kind: 'output' } },
    { ...choice, others },
  );
  return (
    made && {
      ...made,
      ...unseenBy(photo, made.steps, [made.result]),
      label,
      selection: pick ? made.selection : photo.selection,
    }
  );
}

/** What fills what is erased: the model, or the texture round it. */
export type EraseBy = 'model' | 'texture';

/** How what is selected is filled from around it. */
export type AreaFillBy = {
  fill: EraseBy;
  /** How far past the selection it reaches, in % of the shorter side (`area-margin.ts`). */
  margin: number;
  /** Where (`areaUses`' `erase` or `fill`). */
  use: UseOn;
  /** The fill is picked after: its values are what comes next. */
  pick?: boolean;
};

/**
 * What is selected taken away, and filled from around it (Photoshop's
 * Delete and Fill Selection, Content-Aware Fill), as a step where `use`
 * says. `too-wide` when more than half the picture would be filled: asked
 * of the window only where the box round it is that large. The result is
 * the step's id.
 */
export async function fillAroundFlow(
  photo: PhotoDocument,
  { fill, margin, use, pick = false }: AreaFillBy,
  ports: Ports & Pick<PhotoPorts, 'areaShare'>,
): Promise<Flow<string>> {
  const { frame } = ports;
  const selected = await selectedShape(photo, ports);
  if (!selected) return { problem: 'nothing' };
  const mask = widened(selected.shape, margin);
  const box = areaBox(mask, frame) ?? WHOLE;
  if (box.width * box.height > MOST) {
    const job = areaJob(photo, mask);
    if (job && (await ports.areaShare(job)) > MOST) {
      return { problem: 'too-wide', assets: selected.assets };
    }
  }
  const anchor = anchorOf(photo, use);
  return asAsked(
    photo,
    (now, others) => {
      const index = indexNow(now, anchor, true);
      return index === null
        ? null
        : laidIn(
            now,
            {
              toolId: 'layer:inpaint',
              values: { fill, ...maskValues({ kind: 'area', area: mask }) },
              index,
            },
            {
              label: pick ? 'Fill selection' : 'Erase selection',
              pick,
              others,
            },
          );
    },
    selected.assets,
  );
}

/** What a step's layer has, with what it starts with. */
const propsOf = (step: Step) => stepLayers(step)?.[0]?.props ?? {};

/** What of a layer decides what its mask hides of it: all but the mask, which what was erased of it before changed. */
function restOf(photo: PhotoDocument, id: string) {
  const step = maskStepOf(photo, id);
  if (!step) return null;
  const { values, ...rest } = step;
  return [
    rest,
    Object.entries(values).filter(([key]) => !key.startsWith('mask')),
    isStepLocked(photo, step),
  ];
}

/**
 * A layer's mask with the selection taken from it (what is there is
 * hidden, and can be shown again), or with only the selection kept.
 * `masked` when it is masked by another's brightness, which no area says.
 */
export async function hideFlow(
  photo: PhotoDocument,
  { maskId, keep = false }: { maskId: string; keep?: boolean },
  ports: Pick<Ports, 'maskAsset' | 'frame'>,
): Promise<Flow<string>> {
  const step = maskStepOf(photo, maskId);
  if (!step) return { problem: 'nothing' };
  if (maskAsArea(propsOf(step)) === null) return { problem: 'masked' };
  const selected = await selectedShape(photo, ports);
  if (!selected) return { problem: 'nothing' };
  return asAsked(
    photo,
    (now) => {
      const on = maskStepOf(now, maskId);
      const mask = on && maskAsArea(propsOf(on));
      if (!on || !mask) return null;
      const next = changedBy(
        mask,
        keep ? 'intersect' : 'subtract',
        selected.shape,
      );
      // The side that is kept is the selection's own, and so is its fringe.
      const fringe = keep && photo.area?.decontaminate;
      return {
        label: keep ? 'Remove background' : 'Erase selection',
        steps: now.steps.map((each) =>
          each.id === on.id
            ? {
                ...each,
                values: {
                  ...each.values,
                  ...maskValues({ kind: 'area', area: next }),
                  ...(fringe ? { maskDecontaminate: fringe } : {}),
                },
              }
            : each,
        ),
        selection: now.selection,
        result: on.id,
      };
    },
    selected.assets,
    { also: (now) => restOf(now, maskId) },
  );
}

const CUTOUT_TOOL = 'layer:cutout';

/**
 * All of the photo but the selection made clear, kept to be shown again:
 * the photo's cutout with the selection as what it keeps, no model asked
 * (the one it has already, when it has one: there is one background). The
 * result is its step's id; null in `held` when that one is locked.
 */
export async function backgroundFlow(
  photo: PhotoDocument,
  ports: Pick<Ports, 'maskAsset' | 'frame'>,
): Promise<Flow<string>> {
  const own = ownStep(photo, CUTOUT_TOOL);
  if (own && isStepLocked(photo, own)) {
    return {
      problem: 'held',
      held: [{ toolId: CUTOUT_TOOL, stepId: own.id, by: 'locked' }],
    };
  }
  const selected = await selectedShape(photo, ports);
  if (!selected) return { problem: 'nothing' };
  const values: FormValues = {
    keep: {
      parts: [{ op: 'add', shape: selected.shape }],
      feather: 0,
      invert: false,
    },
    fringe: photo.area?.decontaminate ?? 0,
    background: 'transparent',
  };
  const label = 'Remove background';
  return asAsked(
    photo,
    (now, others) => {
      const there = ownStep(now, CUTOUT_TOOL);
      if (!there) {
        return laidIn(
          now,
          { toolId: CUTOUT_TOOL, values, index: ownIndex(now, CUTOUT_TOOL) },
          { label, pick: false, others },
        );
      }
      if (isStepLocked(now, there)) return null;
      const steps = now.steps.map((step) =>
        step.id === there.id
          ? { ...step, enabled: true, values: { ...step.values, ...values } }
          : step,
      );
      return {
        label,
        steps,
        ...unseenBy(now, steps, [there.id]),
        selection: now.selection,
        result: there.id,
      };
    },
    selected.assets,
  );
}

/** A tool laid over what is selected: `values`, and what shows it there alone (`mask`), at `index`. */
type Laid = {
  toolId: string;
  values?: FormValues;
  mask: AreaMask;
  index: number;
  label?: string;
};

/**
 * Lays a layer at `index`, on no layer, showing where `mask` is alone. One
 * that has no mask of its own (a blur, a mosaic: they say where they are)
 * goes on an adjustment layer whose mask it is, by itself there. The
 * result is the layer's step.
 */
export function layMasked(
  photo: PhotoDocument,
  { toolId, values = {}, mask, index, label }: Laid,
  others: string[],
): Edit<string> | null {
  const tool = getTool(toolId);
  if (!tool) return null;
  const said = label ?? `Add ${tool.name}`;
  const masking = maskValues(mask);
  if (takesMask(toolId)) {
    return laidIn(
      photo,
      { toolId, values: { ...values, ...masking }, index },
      { label: said, pick: true, others },
    );
  }
  const board = getTool(BOARD_TOOL);
  if (!board) return null;
  const groupId = crypto.randomUUID();
  const own = toolStep(board, masking, [], groupId);
  const step = toolStep(tool, values, others, groupId);
  const steps = [...photo.steps];
  steps.splice(index, 0, own, step);
  return {
    label: said,
    steps,
    groups: {
      ...photo.groups,
      [groupId]: {
        id: groupId,
        enabled: true,
        name: tool.name,
        board: true,
        adjusts: true,
      },
    },
    ...unseenBy(photo, steps, [own.id, step.id]),
    selection: { kind: 'step', stepId: step.id },
    result: step.id,
  };
}

/** Whether a tool's layer has a mask of its own. */
export const takesMask = (toolId: string): boolean => {
  const spec = getLayerSpec(layerKindOf(toolId) ?? '');
  return !!spec && isMaskable(spec);
};

/** Where a use goes on the photo as it is by then, over what it went over when `use` was told; null once that is gone. */
export function placeOfUse(
  photo: PhotoDocument,
  use: UseOn,
): (now: PhotoDocument) => number | null {
  const anchor = anchorOf(photo, use);
  return (now) => indexNow(now, anchor, false);
}

/**
 * A layer that changes only what is selected (`toolId`, `values`), where
 * `use` says: over a picture or a fill, or under all that is laid on the
 * photo. The result is its step's id.
 */
export async function layHereFlow(
  photo: PhotoDocument,
  { toolId, values, use, label }: Omit<Laid, 'mask' | 'index'> & { use: UseOn },
  ports: Ports,
): Promise<Flow<string>> {
  const mask = await areaMaskFor(photo, ports);
  if (!mask) return { problem: 'nothing' };
  const placeOf = placeOfUse(photo, use);
  return asAsked(
    photo,
    (now, others) => {
      const index = placeOf(now);
      return index === null
        ? null
        : layMasked(now, { toolId, values, mask, index, label }, others);
    },
    mask.kind === 'pixels' ? [mask.assetId] : [],
  );
}

/** What the Delete key and the Erase button do: what is selected filled from around it, or hidden of the layer it is on, where `use` (`areaUses`' `erase`) says. */
export const eraseSelectedFlow = (
  photo: PhotoDocument,
  by: Omit<AreaFillBy, 'pick'>,
  ports: Ports & Pick<PhotoPorts, 'areaShare'>,
): Promise<Flow<string>> =>
  by.use.maskId
    ? hideFlow(photo, { maskId: by.use.maskId }, ports)
    : fillAroundFlow(photo, by, ports);

/** What Remove background does: only what is selected kept, of the layer `use` (`areaUses`' `background`) says or of the photo. */
export const removeBackgroundFlow = (
  photo: PhotoDocument,
  use: UseOn,
  ports: Pick<Ports, 'maskAsset' | 'frame'>,
): Promise<Flow<string>> =>
  use.maskId
    ? hideFlow(photo, { maskId: use.maskId, keep: true }, ports)
    : backgroundFlow(photo, ports);
