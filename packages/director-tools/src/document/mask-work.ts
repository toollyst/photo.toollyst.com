// `selection` with `layer`: the same actions on a layer's mask, and those of
// its parts, as the mask tool of the editor does them (doc's `changeMask`).

import type { ToolContext, ToolResult } from '@photo/director-mcp';
import {
  areaJob,
  askedOfRow,
  changeEdge,
  changeMaskFlow,
  clearEdge,
  dropHair,
  type EdgeNow,
  type Edit,
  emptied,
  type Flow,
  findHair,
  linkMask,
  type MaskNow,
  type MaskRow,
  maskMoved,
  maskShapes,
  maskShapesBox,
  maskStays,
  maskStepOf,
  modifyMask,
  type PhotoDocument,
  type PhotoPorts,
  paintEdge,
  type RowChange,
  refindFlow,
  refineDoc,
  refineMaskFlow,
  selectionPartFlow,
  selectMaskFlow,
  withoutRow,
  withRow,
} from '@photo/doc';
import {
  type Area,
  type AreaModify,
  type AreaOp,
  type AreaShape,
  type AreaTransform,
  areaModelItems,
  areaTransformMatrix,
  type Rect,
  type Size,
} from '@photo/engine';

import type { ModelsDeps } from '../models/provider';

import type { HandOver } from './hand-over';
import { preparedOr } from './hand-over';
import { maskToChange, partOf } from './mask-said';
import { haveModels } from './models';

/** What `selection` does to a layer's mask alone. */
export const MASK_ACTIONS = [
  'on',
  'off',
  'change_part',
  'find_again',
  'take_out',
  'select',
  'tie',
  'untie',
] as const;
export type MaskAction = (typeof MASK_ACTIONS)[number];

export type MaskWork = {
  layer: string;
  part?: number | null;
  how?: AreaOp | 'replace' | null;
  xy?: number[] | null;
  amount: number | null;
  values?: Record<string, unknown> | null;
};

type Working = {
  deps: ModelsDeps;
  context: ToolContext;
  photo: { id: string; document: PhotoDocument };
  ports: PhotoPorts;
  edit: HandOver;
};

const alone = (shape: AreaShape): Area => ({
  parts: [{ op: 'add', shape }],
  feather: 0,
  invert: false,
});

const rectOf = (xy: number[]): Rect => {
  const [x, y, width, height] = xy;
  return { x, y, width, height };
};

/** A drawn shape somewhere else: what its handles on the photo do. */
function placed({ shape }: MaskRow, xy: number[]): AreaShape {
  if (xy.length < 4) throw new Error('xy takes four numbers here.');
  switch (shape.kind) {
    case 'rect':
    case 'ellipse':
    case 'radial':
      return { ...shape, rect: rectOf(xy) };
    case 'linear': {
      const [x1, y1, x2, y2] = xy;
      return { ...shape, line: { x1, y1, x2, y2 } };
    }
    default:
      throw new Error(
        'Only a rect, ellipse, radial or linear part takes xy: take this one out and add another (select_area).',
      );
  }
}

const NONE = 'That layer has no mask, or nothing would be left of it.';

/** Hands over what a flow of a mask prepared. */
const hand = (
  { context, photo, edit }: Working,
  flow: Flow<unknown>,
  say: string,
): Promise<ToolResult> =>
  edit(context, photo.id, preparedOr(flow, () => say).make);

/** The mask of a layer changed as one edit of the mask tool's. */
const changed = async (
  working: Working,
  layer: string,
  change: (mask: MaskNow) => MaskNow | null,
  label: string,
) => {
  const { document } = working.photo;
  maskToChange(document, layer);
  return hand(
    working,
    await changeMaskFlow(document, layer, change, label, working.ports),
    NONE,
  );
};

/** Turns the mask round. */
export const invertMask = (working: Working, layer: string) =>
  changed(
    working,
    layer,
    (mask) => ({ ...mask, invert: !mask.invert }),
    'Invert mask',
  );

/** The mask's own soft edge, % of the shorter side. */
export const featherMask = (working: Working, layer: string, amount: number) =>
  changed(
    working,
    layer,
    (mask) => ({ ...mask, feather: amount }),
    'Feather mask',
  );

/** How much of what the mask hides it does hide, %. */
export const thinMask = (working: Working, layer: string, density: number) =>
  changed(working, layer, (mask) => ({ ...mask, density }), 'Mask density');

/** Moves, sizes, turns or slants the mask alone, about its own middle: what it masks stays. */
export async function transformMask(
  working: Working,
  layer: string,
  part: number | null | undefined,
  transform: AreaTransform,
): Promise<ToolResult> {
  const { photo, ports } = working;
  const { document } = photo;
  const mask = maskToChange(document, layer);
  const row = part ? partOf(document, layer, part) : null;
  const shapes = maskShapes(mask, row);
  if (!shapes) {
    throw new Error('That mask is what a model keeps: it has no part to move.');
  }
  const { frame } = ports;
  let box = maskShapesBox(shapes, frame);
  if (box === undefined) {
    const aimed = {
      ...document,
      area: undefined,
      below: maskStepOf(document, layer)?.id ?? layer,
    };
    const job = areaJob(aimed, shapes);
    box = job && (await ports.areaBounds(job));
  }
  const middle = box
    ? { x: box.x + box.width / 2, y: box.y + box.height / 2 }
    : { x: 0.5, y: 0.5 };
  const matrix = areaTransformMatrix(
    transform,
    frame,
    transform.origin ?? middle,
  );
  if (!matrix) throw new Error('Give the transform: x, y, scale or rotate.');
  return changed(
    working,
    layer,
    (now) => maskMoved(now, matrix, row),
    'Move mask',
  );
}

/** Puts what is selected in the mask, as one part. */
export const selectionToMask = async (
  working: Working,
  layer: string,
  op: AreaOp | 'replace',
) => {
  maskToChange(working.photo.document, layer);
  return hand(
    working,
    await selectionPartFlow(
      working.photo.document,
      { id: layer, op },
      working.ports,
    ),
    'Nothing is selected, or nothing is left of it: select_area first.',
  );
};

/** The mask changed as a whole, as a selection is (expand …). */
export function reshapeMask(
  { context, photo, ports, edit }: Working,
  layer: string,
  change: AreaModify,
) {
  maskToChange(photo.document, layer);
  return edit(context, photo.id, (now): Edit<unknown> | null =>
    modifyMask(now, layer, change, ports.frame),
  );
}

/** What the mask's edge is refined on, with the edge it has: `part` an edge there is, else the last, or all of it. */
export function refinedOf(
  document: PhotoDocument,
  layer: string,
  part?: number | null,
): Area {
  maskToChange(document, layer);
  const area = refineDoc(
    document,
    layer,
    part ? partOf(document, layer, part) : null,
  )?.area;
  if (!area) throw new Error(NONE);
  return area;
}

/** What an edge is asked to be: its values, strokes after those on it; back as it was first (`clear`), its hair found or let go of. */
export type EdgeAsked = Partial<EdgeNow> & { clear?: boolean; hair?: boolean };

/** The edge of what is selected refined as asked, all of it one edit; null when it is that way already. */
export function edgeAsked(
  photo: PhotoDocument,
  { clear, hair, strokes = [], ...values }: EdgeAsked,
  frame: Size,
): Edit<true> | null {
  let made: Edit<true> | null = null;
  let now = photo;
  const go = (edit: Edit<true> | null) => {
    if (!edit) return;
    made = edit;
    now = { ...now, area: edit.area ?? undefined };
  };
  if (clear) go(clearEdge(now));
  if (hair) go(findHair(now, frame));
  else if (hair === false) go(dropHair(now));
  if (Object.keys(values).length) go(changeEdge(now, values, frame));
  for (const stroke of strokes) go(paintEdge(now, stroke));
  return made;
}

/** Its edge refined, and drawn once: the same row of the list a hand makes. */
export async function refineLayer(
  working: Working,
  layer: string,
  part: number | null | undefined,
  asked: EdgeAsked,
  said?: Parameters<HandOver>[3],
) {
  const { context, photo, ports, edit } = working;
  const { document } = photo;
  const ready = preparedOr(
    await refineMaskFlow(
      document,
      { id: layer, picked: part ? partOf(document, layer, part) : null },
      (doc) => edgeAsked(doc, asked, ports.frame),
      ports,
    ),
    () => 'Its edge is that way already.',
  );
  return edit(context, photo.id, ready.make, said);
}

/** One of the mask's own actions. */
export async function workOnMask(
  working: Working,
  action: MaskAction,
  { layer, part, how, xy, amount, values }: MaskWork,
): Promise<ToolResult> {
  const { deps, context, photo, ports } = working;
  const { document } = photo;
  if (action === 'select') {
    maskToChange(document, layer, true);
    return hand(working, await selectMaskFlow(document, layer, ports), NONE);
  }
  if (action === 'tie' || action === 'untie') {
    maskToChange(document, layer);
    if (maskStays(document, layer) === null) {
      throw new Error('That layer has no mask of its own to tie or let go.');
    }
    return working.edit(context, photo.id, (now) =>
      linkMask(now, layer, action === 'untie'),
    );
  }
  const row = part ? partOf(document, layer, part) : null;
  if (action === 'on' || action === 'off') {
    const off = action === 'off';
    if (!row && maskToChange(document, layer).place === 'keep') {
      throw new Error('A cutout’s mask goes with it: hide the layer instead.');
    }
    return changed(
      working,
      layer,
      (mask) => (row ? withRow(mask, row, { off }) : { ...mask, off }),
      row ? 'Change mask' : off ? 'Turn mask off' : 'Turn mask on',
    );
  }
  if (action === 'take_out') {
    return changed(
      working,
      layer,
      (mask) => (row ? withoutRow(mask, row) : emptied(mask)),
      row ? 'Remove from mask' : 'Remove mask',
    );
  }
  const picked = partOf(document, layer, part);
  if (action === 'find_again') {
    const asked = askedOfRow(picked);
    if (!asked) {
      throw new Error('That part was drawn, not found: change_part moves it.');
    }
    await haveModels(
      deps,
      context,
      areaModelItems(alone(asked)),
      'Nothing was found again',
    );
    return hand(
      working,
      await refindFlow(
        document,
        { id: layer, row: picked, ...(values ? { values } : {}) },
        ports,
      ),
      'Nothing was found there: the part is as it was.',
    );
  }
  if (picked.role !== 'part') {
    throw new Error(
      'That is no part to combine: a brush paints over those before it, an edge is refined (refine).',
    );
  }
  const change: RowChange = {
    ...(how && how !== 'replace' ? { op: how } : {}),
    ...(xy ? { shape: placed(picked, xy) } : {}),
    ...(amount === null ? {} : { soft: amount }),
  };
  if (!Object.keys(change).length) {
    throw new Error('Give how, xy or amount: what of the part is to change.');
  }
  return changed(
    working,
    layer,
    (mask) => withRow(mask, picked, change),
    'Change mask',
  );
}
