import {
  type Affine,
  applyAffine,
  getLayerSpec,
  hashString,
  LINK_KEYS,
  layerKindOf,
  movesPicture,
  multiplyAffine,
  type Placement,
  placementAffine,
  placementFromAffine,
  type Rect,
  type Size,
  stableStringify,
} from '@photo/engine';
import { reframeSteps } from '../canvas/reframe';
import type {
  FontFile,
  FromLibrary,
  PhotoDocument,
  Step,
  StepGroup,
} from '../document';
import type { Edit } from '../edit';
import { groupIntoBoard, renamedGroups, ungroup } from '../edits';
import { isGroup, isStep } from '../history/version';
import { photosRead } from '../photo-refs';
import {
  BOARD_TOOL,
  groupChain,
  groupSpan,
  groupSteps,
  listedAs,
} from '../read';
import { stepAssets } from '../retouch/bake';
import { fontFilesOf } from '../text/font-files';
import { placedBox } from './align';
import { originalBox } from './copies';
import { mapped } from './relinked';
import { moveAll } from './transform';

/*
 * An element of the shared library: a layer with all that is on it (a logo,
 * a badge, a price tag), kept apart from the photo it was made in, to put
 * on any other. It lies there as it was made: every shape and letter its
 * own, sharp at any size. The layer it becomes remembers what it came from
 * (`StepGroup.from`), so when the one in the library is made anew it can
 * follow: what is on it changes, where it is, how large, how it is turned
 * and how it is laid stay.
 */

/** An element's file read again; null when it is none. */
export function readElement(text: string): Element | null {
  try {
    const kept = JSON.parse(text) as Element;
    const { steps, groups, root, size, box } = kept;
    return Array.isArray(steps) &&
      steps.every(isStep) &&
      isGroup(groups?.[root]) &&
      Object.values(groups).every(isGroup) &&
      size?.width > 0 &&
      size?.height > 0 &&
      box?.width > 0 &&
      box?.height > 0
      ? kept
      : null;
  } catch {
    return null;
  }
}

/** A layer kept whole: its steps and layers, on a canvas of `size` (pixels), where it was. */
export type Element = {
  steps: Step[];
  /** The layers its steps are on, the outermost (`root`) with them. */
  groups: Record<string, StepGroup>;
  root: string;
  size: Size;
  /** Round what shows of it, 0–1 of that canvas. */
  box: Rect;
  /** The font files its text is set in, that the photo held. */
  fonts?: FontFile[];
};

/** Why a layer can't be kept as it is. */
export type ElementProblem =
  | { problem: 'nothing' }
  /** It draws other open photos, by these steps: to be made pixels first. */
  | { problem: 'photos'; steps: string[] }
  /** It is drawn from a layer that isn't in it. */
  | { problem: 'others' };

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;

/** A step on its own: following no swatch or style of the photo it was in. */
function unlinked(step: Step): Step {
  const { links: _links, graphicStyle: _style, ...rest } = step;
  const { runs } = rest.values;
  if (!Array.isArray(runs)) return rest;
  return {
    ...rest,
    values: {
      ...rest.values,
      runs: runs.map((run: Record<string, unknown>) =>
        Object.fromEntries(
          Object.entries(run).filter(
            ([key]) => !(LINK_KEYS as string[]).includes(key),
          ),
        ),
      ),
    },
  };
}

/**
 * Layers of a photo as one element: a layer as it is, several (or a step
 * on none) on a layer of their own. `frame` is the picture they draw on.
 */
export function elementOf(
  photo: PhotoDocument,
  ids: readonly string[],
  name: string,
  frame: Size,
  /** For the photo it is of: it follows what it followed, and reads what it read. */
  { asIs = false }: { asIs?: boolean } = {},
): Element | ElementProblem {
  const listed = [...new Set(ids.map((id) => listedAs(photo, id)))];
  let from = photo;
  let root = listed.length === 1 && photo.groups[listed[0]]?.board && listed[0];
  if (!root) {
    const made = groupIntoBoard(photo, listed, name);
    const { selection } = made ?? {};
    const own =
      selection?.kind === 'step'
        ? made?.steps.find(({ id }) => id === selection.stepId)
        : undefined;
    if (!made || !own?.groupId) return { problem: 'nothing' };
    from = { ...photo, steps: made.steps, groups: made.groups ?? photo.groups };
    root = own.groupId;
  }
  const held = groupSteps(from, root);
  if (held.length < 2) return { problem: 'nothing' };
  const reading = asIs ? [] : held.filter((step) => photosRead([step]).length);
  if (reading.length) {
    return { problem: 'photos', steps: reading.map(({ id }) => id) };
  }
  const steps = asIs ? held : held.map(unlinked);
  const own = new Set([
    ...steps.map(({ id }) => id),
    ...steps.flatMap(({ groupId }) => groupId ?? []),
    root,
  ]);
  const elsewhere = new Set(
    [...from.steps.map(({ id }) => id), ...Object.keys(from.groups)].filter(
      (id) => !own.has(id),
    ),
  );
  const named = JSON.stringify(steps.map(({ values }) => values)).match(UUID);
  if (!asIs && named?.some((id) => elsewhere.has(id)))
    return { problem: 'others' };
  const {
    parent: _parent,
    from: _from,
    folded: _folded,
    ...top
  } = from.groups[root];
  const groups: Record<string, StepGroup> = {
    ...Object.fromEntries(
      Object.entries(from.groups).filter(([id]) => own.has(id)),
    ),
    [root]: { ...top, name, enabled: true },
  };
  const uses = new Set(stepAssets(steps));
  const fonts = fontFilesOf(photo).filter(({ id }) => uses.has(id));
  return {
    steps,
    groups,
    root,
    size: { width: frame.width, height: frame.height },
    box: originalBox(from, root, frame) ?? WHOLE,
    ...(fonts.length ? { fonts } : {}),
  };
}

const WHOLE: Rect = { x: 0, y: 0, width: 1, height: 1 };

/** The element's files: what its steps draw. */
export const elementAssets = (element: Element): string[] =>
  stepAssets(element.steps);

/**
 * An element as a file of its own, named by what it holds: the same layer
 * kept again is the same file, whatever its steps are called inside.
 */
export function elementFile(element: Element): { id: string; text: string } {
  const { steps, groups, root: _root, ...rest } = element;
  // In the order things are in it, whatever they are called.
  const order = new Map<string, string>();
  for (const id of steps.flatMap(({ groupId = '', id }) => [groupId, id])) {
    if (!order.has(id)) order.set(id, `#${order.size}`);
  }
  const said = stableStringify({
    ...rest,
    steps: mapped(steps, order),
    groups: [...order.keys()].flatMap((id) =>
      groups[id] ? mapped(groups[id], order) : [],
    ),
  });
  return {
    id: `element-${hashString(said)}${hashString(`${said}.`)}`,
    text: JSON.stringify(element),
  };
}

/** Its steps and layers under new ids, whatever in them names one of them naming the new. */
function copied(steps: readonly Step[], { groups, root }: Element) {
  const layers = new Map(
    Object.keys(groups).map((id) => [id, crypto.randomUUID() as string]),
  );
  const ids = new Map([
    ...layers,
    ...steps.map(({ id }) => [id, crypto.randomUUID() as string] as const),
  ]);
  return {
    root: ids.get(root) as string,
    copies: steps.map((step) => ({
      ...step,
      id: ids.get(step.id) as string,
      ...(step.groupId ? { groupId: ids.get(step.groupId) } : {}),
      values: mapped(step.values, ids),
    })),
    groups: renamedGroups(groups, layers),
  };
}

const documentOf = ({ steps, groups }: Element): PhotoDocument => ({
  steps,
  groups,
  selection: { kind: 'output' },
});

const scaled = ({ width, height }: Size, by: number): Size => ({
  width: width * by,
  height: height * by,
});

/** An element's steps `by` times as large, lines and all, its canvas's top left at `at` (pixels) on `frame`. */
const laid = (
  element: Element,
  by: number,
  at: { x: number; y: number },
  frame: Size,
): Step[] =>
  reframeSteps(documentOf(element), {
    from: scaled(element.size, by),
    to: frame,
    at,
  });

const boxOf = ({ x, y, width, height }: Rect): Placement => ({
  x,
  y,
  width,
  height,
  rotation: 0,
});

const pictureIn = ({ values }: Step, always?: boolean) => {
  const placement = (values.placement as Placement | undefined) ?? boxOf(WHOLE);
  const source = (values.source as Rect | undefined) ?? WHOLE;
  return always || movesPicture(placement, source)
    ? { placement, source }
    : null;
};

/** Whether something on it has no box to move it by (a brush's strokes): then all of it moves as one picture. */
const asPicture = ({ steps }: Pick<Element, 'steps'>) =>
  steps.some((step) => {
    const kind = layerKindOf(step.toolId);
    return !!kind && !!getLayerSpec(kind)?.content && !placedBox(step);
  });

/** The part of the photo an element laid there takes when it moves as one picture; null when it doesn't. */
function pictureOf(
  element: Element,
  steps: readonly Step[],
  by: number,
  at: { x: number; y: number },
  frame: Size,
): { placement: Placement; source: Rect } | null {
  const root = steps.find((step) => isRoot(step, element.root));
  const own = root && pictureIn(root);
  if (own) return own;
  if (!asPicture(element)) return null;
  const source = {
    x: at.x / frame.width,
    y: at.y / frame.height,
    width: (element.size.width * by) / frame.width,
    height: (element.size.height * by) / frame.height,
  };
  return { placement: boxOf(source), source };
}

const isRoot = (step: Step, root: string) =>
  step.groupId === root && step.toolId === BOARD_TOOL;

/**
 * An element alone, `side` px on its longer side at most: how it is shown
 * in a list.
 */
export function elementAlone(
  element: Element,
  side: number,
): Pick<PhotoDocument, 'steps' | 'groups'> & { size: Size } {
  const { box, size } = element;
  const [w, h] = [box.width * size.width, box.height * size.height];
  const by = Math.min(1, side / Math.max(w, h));
  const room = {
    width: Math.max(1, Math.ceil(w * by)),
    height: Math.max(1, Math.ceil(h * by)),
  };
  const at = { x: -box.x * size.width * by, y: -box.y * size.height * by };
  const { groups } = element;
  return { steps: laid(element, by, at, room), groups, size: room };
}

/** How large on another photo: the same share of it as where it was made, never past most of it. */
function sizeOn({ size, box }: Element, frame: Size): number {
  const same =
    Math.min(frame.width, frame.height) / Math.min(size.width, size.height);
  const [w, h] = [box.width * size.width, box.height * size.height];
  if (!(w > 0 && h > 0)) return same;
  // One that filled its picture may fill this one.
  const most = Math.max(0.8, Math.min(1, Math.max(box.width, box.height)));
  return Math.min(same, (most * frame.width) / w, (most * frame.height) / h);
}

/** An element `by` times as large on a photo of `frame`: under new ids, on a layer of its own. */
function putDown(
  photo: PhotoDocument,
  element: Element,
  by: number,
  frame: Size,
  at?: { x: number; y: number } | null,
) {
  const { box, size } = element;
  const [w, h] = [box.width * size.width * by, box.height * size.height * by];
  /** The gap there was before it, shared the same way. */
  const kept = (start: number, side: number, room: number) =>
    side < 1 ? (start / (1 - side)) * room : room / 2;
  const left = at
    ? at.x * frame.width - w / 2
    : kept(box.x, box.width, frame.width - w);
  const top = at
    ? at.y * frame.height - h / 2
    : kept(box.y, box.height, frame.height - h);
  const corner = {
    x: left - box.x * size.width * by,
    y: top - box.y * size.height * by,
  };
  const down = laid(element, by, corner, frame);
  const picture = pictureOf(element, down, by, corner, frame);
  const steps = picture
    ? down.map((step) =>
        isRoot(step, element.root)
          ? { ...step, values: { ...step.values, ...picture } }
          : step,
      )
    : down;
  const held = new Set(fontFilesOf(photo).map(({ id }) => id));
  const fonts = (element.fonts ?? []).filter(({ id }) => !held.has(id));
  return {
    ...copied(steps, element),
    picture: !!picture,
    library: fonts.length
      ? {
          library: {
            ...photo.library,
            fonts: [...fontFilesOf(photo), ...structuredClone(fonts)],
          },
        }
      : {},
  };
}

/**
 * An element put on a photo of `frame`, on top, on a layer of its own:
 * where it was on its picture (a corner stays that corner), or its middle
 * at `at` (0–1). One undo; the result is its layer.
 */
export function placeElement(
  photo: PhotoDocument,
  element: Element,
  from: Pick<FromLibrary, 'id' | 'was'> | null,
  frame: Size,
  at?: { x: number; y: number } | null,
): Edit<string> {
  const by = sizeOn(element, frame);
  const { root, copies, groups, picture, library } = putDown(
    photo,
    element,
    by,
    frame,
    at,
  );
  const own = copies.find((step) => isRoot(step, root));
  return {
    label: `Add ${element.groups[element.root].name}`,
    steps: [...photo.steps, ...copies],
    groups: {
      ...photo.groups,
      ...groups,
      [root]: {
        ...groups[root],
        ...(from
          ? { from: { ...from, by, ...(picture ? { picture: true } : {}) } }
          : {}),
      },
    },
    selection: own
      ? { kind: 'step', stepId: own.id }
      : { kind: 'group', groupId: root },
    ...library,
    result: root,
  };
}

/** As large as it was, pixel for pixel; past the photo's edges, the share of it it was of its own. */
function pastedSize(element: Element, frame: Size): number {
  const { box, size } = element;
  const fits =
    box.width * size.width <= frame.width + 0.5 &&
    box.height * size.height <= frame.height + 0.5;
  const same = size.width === frame.width && size.height === frame.height;
  return fits || same ? 1 : sizeOn(element, frame);
}

/** Where the layer selected ends in the stack, to put something right over it; the top with none. */
function overSelected(photo: PhotoDocument): number {
  const { selection } = photo;
  const id =
    selection.kind === 'step'
      ? selection.stepId
      : selection.kind === 'group'
        ? selection.groupId
        : null;
  if (!id) return photo.steps.length;
  const step = photo.steps.find((each) => each.id === id);
  const outer = groupChain(photo.groups, step ? step.groupId : id).at(-1);
  const end = outer
    ? groupSpan(photo, outer)?.end
    : step && photo.steps.indexOf(step);
  return end === undefined ? photo.steps.length : end + 1;
}

/**
 * Layers copied (`elementOf`) pasted on a photo, right over what is
 * selected there: where they were and pixel for pixel, or, too large for
 * it, as much of it as they were of theirs; their middle at `at` (0–1) when
 * that is given. `whole`: it was one layer; else each is a layer again.
 * One undo; the result is the layers, by what lists them.
 */
export function pasteElement(
  photo: PhotoDocument,
  element: Element,
  frame: Size,
  { whole, at }: { whole: boolean; at?: { x: number; y: number } | null },
): Edit<string[]> {
  const { root, copies, groups, library } = putDown(
    photo,
    element,
    pastedSize(element, frame),
    frame,
    at,
  );
  const index = overSelected(photo);
  const on: PhotoDocument = {
    ...photo,
    steps: photo.steps.toSpliced(index, 0, ...copies),
    groups: { ...photo.groups, ...groups },
  };
  const apart = whole ? null : ungroup(on, root);
  const steps = apart?.steps ?? on.steps;
  const made = apart?.groups ?? on.groups;
  const mine = new Set(copies.map(({ id }) => id));
  const ids = [
    ...new Set(
      steps.flatMap((step) => {
        if (!mine.has(step.id)) return [];
        return groupChain(made, step.groupId).at(-1) ?? step.id;
      }),
    ),
  ];
  const last = ids.at(-1);
  const own = steps.find(
    (step) => step.id === last || (last !== undefined && isRoot(step, last)),
  );
  return {
    label:
      ids.length === 1
        ? `Paste ${element.groups[element.root].name}`
        : `Paste ${ids.length} layers`,
    steps,
    groups: made,
    selection: own
      ? { kind: 'step', stepId: own.id }
      : last
        ? { kind: 'group', groupId: last }
        : photo.selection,
    ...library,
    result: ids,
  };
}

/** What of a layer's own step is how it lies there, not what it is. */
const LYING = new Set(['placement', 'source', 'opacity', 'blend']);
const lies = (key: string) => LYING.has(key) || key.startsWith('mask');

const NEAR = 2e-3;
/** The same but for what counting it through frames leaves. */
function near(a: unknown, b: unknown): boolean {
  if (typeof a === 'number' && typeof b === 'number') {
    return Math.abs(a - b) <= NEAR * Math.max(1, Math.abs(a), Math.abs(b));
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((each, i) => near(each, b[i]));
  }
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    const [x, y] = [a, b] as Record<string, unknown>[];
    return [...new Set([...Object.keys(x), ...Object.keys(y)])].every((key) =>
      near(x[key], y[key]),
    );
  }
  return a === b;
}

const invert = ([a, b, c, d, e, f]: Affine): Affine => {
  const det = a * d - b * c || 1e-12;
  return [
    d / det,
    -b / det,
    -c / det,
    a / det,
    (c * f - d * e) / det,
    (b * e - a * f) / det,
  ];
};

/** Where an element lies on the photo: how large it was laid, and what was done to it since. */
type Lying = { by: number; at: { x: number; y: number }; since: Affine };

/** The first thing with a box of each of two of the same things in the same order, else the first of one kind. */
function sameThing(old: readonly Step[], now: readonly Step[]) {
  const boxed = (step: Step) => !!placedBox(step);
  const alike = old.length === now.length;
  const from = old.findIndex(boxed);
  if (from < 0) return null;
  const to = alike
    ? now[from]
    : now.find((step) => boxed(step) && step.toolId === old[from].toolId);
  const [a, b] = [placedBox(old[from])?.box, to && placedBox(to)?.box];
  return a && b ? { was: a, is: b } : null;
}

function lyingOf(
  old: Element,
  now: readonly Step[],
  by: number,
  frame: Size,
  picture?: boolean,
): Lying | null {
  const size = scaled(old.size, by);
  const thing = sameThing(old.steps, now);
  if (!thing) {
    // Strokes alone: where their picture was laid.
    const root = now.find(({ toolId }) => toolId === BOARD_TOOL);
    const own = root && pictureIn(root, picture);
    return own
      ? {
          by,
          at: {
            x: own.source.x * frame.width,
            y: own.source.y * frame.height,
          },
          since: [1, 0, 0, 1, 0, 0],
        }
      : null;
  }
  const middle = ({ x, y, width, height }: Placement, of: Size) => ({
    x: (x + width / 2) * of.width,
    y: (y + height / 2) * of.height,
  });
  const [then, here] = [middle(thing.was, size), middle(thing.is, frame)];
  const at = { x: here.x - then.x, y: here.y - then.y };
  const [box] = laid({ ...old, steps: old.steps }, by, at, frame).flatMap(
    (step, index) =>
      placedBox(old.steps[index]) ? (placedBox(step)?.box ?? []) : [],
  );
  if (!box) return null;
  return {
    by,
    at,
    since: multiplyAffine(
      placementAffine(thing.is, frame),
      invert(placementAffine(box, frame)),
    ),
  };
}

/** The steps moved, sized and turned the way what they stand for was. */
function goneTo(
  steps: Step[],
  element: Element,
  since: Affine,
  frame: Size,
): Step[] {
  const made = moveAll(
    { ...documentOf(element), steps },
    [
      {
        ids: [element.root],
        box: (box) =>
          placementFromAffine(
            multiplyAffine(since, placementAffine(box, frame)),
            frame,
            box,
          ) ?? box,
        point: (x, y) => {
          const [px, py] = applyAffine(
            since,
            x * frame.width,
            y * frame.height,
          );
          return [px / frame.width, py / frame.height];
        },
      },
    ],
    frame,
  );
  return made?.steps ?? steps;
}

/** Whether what is on the layer is still what it came with, where it lies aside. */
function untouched(
  old: Element,
  now: readonly Step[],
  groups: PhotoDocument['groups'],
  lying: Lying,
  frame: Size,
): boolean {
  if (old.steps.length !== now.length) return false;
  const then = goneTo(
    laid(old, lying.by, lying.at, frame),
    old,
    lying.since,
    frame,
  );
  const names = new Map(
    old.steps.flatMap((step, index) => {
      const { id, groupId } = now[index];
      return [
        [step.id, id] as const,
        ...(step.groupId && groupId ? [[step.groupId, groupId] as const] : []),
      ];
    }),
  );
  return then.every((step, index) => {
    const is = now[index];
    if (step.toolId !== is.toolId || step.enabled !== is.enabled) return false;
    if ((step.groupId && names.get(step.groupId)) !== is.groupId) return false;
    if (
      step.toolId === BOARD_TOOL &&
      step.groupId !== old.root &&
      groups[is.groupId ?? '']?.enabled !==
        old.groups[step.groupId ?? '']?.enabled
    ) {
      return false;
    }
    const root = isRoot(step, old.root);
    const values = mapped(step.values, names) as Record<string, unknown>;
    return [...new Set([...Object.keys(values), ...Object.keys(is.values)])]
      .filter((key) => !root || !lies(key))
      .every((key) => near(values[key], is.values[key]));
  });
}

/** Where the element `old` lies as the layer `groupId`, and whether it was changed there. */
function standing(
  photo: PhotoDocument,
  groupId: string,
  old: Element | null,
  frame: Size,
): { now: Step[]; lying: Lying | null; edited: boolean } {
  const now = groupSteps(photo, groupId);
  if (!old) return { now, lying: null, edited: true };
  const { by = 1, picture } = photo.groups[groupId]?.from ?? {};
  const first = lyingOf(old, now, by, frame, picture);
  if (!first) return { now, lying: null, edited: true };
  // Sized by the canvas, its lines went with it; by hand, they stayed.
  const [a, b, c, d] = first.since;
  const grown = by * Math.sqrt(Math.abs(a * d - b * c));
  const ways = [first, lyingOf(old, now, grown, frame, picture)];
  const lying = ways.find(
    (way) => way && untouched(old, now, photo.groups, way, frame),
  );
  return { now, lying: lying ?? first, edited: !lying };
}

/** Whether what is on a layer that came from the library was changed on this photo: following would undo that. */
export const elementEdited = (
  photo: PhotoDocument,
  groupId: string,
  old: Element,
  frame: Size,
): boolean => standing(photo, groupId, old, frame).edited;

/**
 * The layer `groupId`, which came from the library as `old`, made what the
 * library has now, `next` (its file `was`): what is on it and its style
 * change; where it is, how large, how it is turned and how it is laid (its
 * opacity, blend and mask) stay. One undo. Null when there is no such
 * layer, or it is locked.
 */
export function followElement(
  photo: PhotoDocument,
  groupId: string,
  old: Element | null,
  next: Element,
  was: string,
  frame: Size,
): Edit<string> | null {
  const group = photo.groups[groupId];
  const own = photo.steps.find((step) => isRoot(step, groupId));
  if (!group?.from || !own || group.locked) return null;
  const { lying, now } = standing(photo, groupId, old, frame);
  const lay = (at: { x: number; y: number }) => {
    const down = laid(next, by, at, frame);
    const picture = pictureOf(next, down, by, at, frame);
    const was = pictureIn(own, group.from?.picture);
    if (!picture) return { down, picture: null };
    // One picture still: its box as much larger as the picture is, about its middle.
    const of = was ?? picture;
    const [w, h] = [
      (of.placement.width * picture.source.width) / of.source.width,
      (of.placement.height * picture.source.height) / of.source.height,
    ];
    const { x, y, width, height } = of.placement;
    const placement = {
      ...of.placement,
      x: x + (width - w) / 2,
      y: y + (height - h) / 2,
      width: w,
      height: h,
    };
    return { down, picture: { placement, source: picture.source } };
  };
  let steps: Step[];
  let picture: ReturnType<typeof lay>['picture'];
  let by = group.from.by ?? 1;
  if (lying) {
    by = lying.by;
    const laidDown = lay(lying.at);
    picture = laidDown.picture;
    steps = picture
      ? laidDown.down
      : goneTo(laidDown.down, next, lying.since, frame);
  } else {
    // Nothing of it is as it was: into the middle of what is there now.
    const there = originalBox(photo, groupId, frame) ?? WHOLE;
    const size = scaled(next.size, by);
    const laidDown = lay({
      x:
        (there.x + there.width / 2) * frame.width -
        (next.box.x + next.box.width / 2) * size.width,
      y:
        (there.y + there.height / 2) * frame.height -
        (next.box.y + next.box.height / 2) * size.height,
    });
    steps = laidDown.down;
    picture = laidDown.picture;
  }
  const { root, copies, groups } = copied(steps, next);
  const back = new Map([[root, groupId]]);
  const made = copies.map((step): Step => {
    const inPlace = step.groupId === root ? { ...step, groupId } : step;
    if (!isRoot(step, root)) return mapped(inPlace, back);
    const kept = Object.entries(own.values).filter(([key]) => lies(key));
    const given = Object.entries(step.values).filter(([key]) => !lies(key));
    return {
      ...inPlace,
      id: own.id,
      values: { ...Object.fromEntries([...given, ...kept]), ...picture },
    };
  });
  const gone = new Set(now.map(({ id }) => id));
  const at = photo.steps.findIndex(({ id }) => gone.has(id));
  const rest = photo.steps.filter(({ id }) => !gone.has(id));
  const held = new Set(fontFilesOf(photo).map(({ id }) => id));
  const fonts = (next.fonts ?? []).filter(({ id }) => !held.has(id));
  const { parent } = group;
  return {
    label: `Update ${group.name}`,
    steps: [...rest.slice(0, at), ...made, ...rest.slice(at)],
    groups: {
      ...Object.fromEntries(
        Object.entries(photo.groups).filter(
          ([id]) => id === groupId || !now.some((step) => step.groupId === id),
        ),
      ),
      ...Object.fromEntries(
        Object.entries(groups)
          .filter(([id]) => id !== root)
          .map(([id, each]) => [
            id,
            each.parent === root ? { ...each, parent: groupId } : each,
          ]),
      ),
      [groupId]: {
        ...group,
        name: groups[root].name,
        ...(parent ? { parent } : {}),
        from: {
          id: group.from.id,
          was,
          by,
          ...(picture ? { picture: true } : {}),
        },
      },
    },
    selection: photo.selection,
    ...(fonts.length
      ? {
          library: {
            ...photo.library,
            fonts: [...fontFilesOf(photo), ...structuredClone(fonts)],
          },
        }
      : {}),
    result: groupId,
  };
}
