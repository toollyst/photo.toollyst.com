import type { Rect, Size } from '@photo/engine';
import { areaReads, maskWithArea } from '../area/area';
import { areaBox } from '../area/area-box';
import { artboardsOf } from '../canvas/artboards';
import type { PhotoDocument } from '../document';
import { chained, type Edit, settle } from '../edit';
import { groupIntoBoard, ungroup } from '../edits';
import { guarded } from '../flow-reads';
import type { Flow, PhotoPorts } from '../flows';
import { foundMaskFor, maskOnLayer } from '../mask/mask-found';
import { groupChain, groupSpan } from '../read';
import { type Element, isRoot, landing, putDown, sizeOn } from './elements';

/*
 * Layers copied put on a photo: where they were, right over or under what is
 * selected, inside or outside the selection, or on every page alike.
 */

export type HowPasted = {
  /** It was one layer; else each is a layer again. */
  whole: boolean;
  /** Where its middle goes (0–1), not where it was. */
  at?: { x: number; y: number } | null;
  /** Right under what is selected, not over it. */
  under?: boolean;
};

/** As large as it was, pixel for pixel; past the photo's edges, the share of it it was of its own. */
function pastedSize(element: Element, frame: Size): number {
  const { box, size } = element;
  const fits =
    box.width * size.width <= frame.width + 0.5 &&
    box.height * size.height <= frame.height + 0.5;
  const same = size.width === frame.width && size.height === frame.height;
  return fits || same ? 1 : sizeOn(element, frame);
}

/** Where to put something right over what is selected, or right under it; on top, or under all of them, with nothing selected. */
function besideSelected(photo: PhotoDocument, under: boolean): number {
  const { selection } = photo;
  const id =
    selection.kind === 'step'
      ? selection.stepId
      : selection.kind === 'group'
        ? selection.groupId
        : null;
  const none = under ? 0 : photo.steps.length;
  if (!id) return none;
  const step = photo.steps.find((each) => each.id === id);
  const outer = groupChain(photo.groups, step ? step.groupId : id).at(-1);
  if (outer) {
    const span = groupSpan(photo, outer);
    return span ? (under ? span.start : span.end + 1) : none;
  }
  const at = step ? photo.steps.indexOf(step) : -1;
  return at < 0 ? none : under ? at : at + 1;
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
  { whole, at, under = false }: HowPasted,
): Edit<string[]> {
  const { root, copies, groups, library } = putDown(
    photo,
    element,
    pastedSize(element, frame),
    frame,
    at,
  );
  const index = besideSelected(photo, under);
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

/** Whether two boxes have something in common. */
const meets = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  b.x < a.x + a.width &&
  a.y < b.y + b.height &&
  b.y < a.y + a.height;

/**
 * Photoshop's Paste Into and Paste Outside: what is copied on a layer whose
 * mask is the selection, or all but it, and what was pasted selected in it:
 * it moves behind the mask, which stays. Where it was; in the middle of the
 * selection when none of it would show there. The result is what was
 * pasted, by what lists it.
 */
export async function pasteInAreaFlow(
  photo: PhotoDocument,
  element: Element,
  ports: Pick<PhotoPorts, 'frame' | 'combine' | 'maskAsset'>,
  { whole, outside, name }: { whole: boolean; outside: boolean; name: string },
): Promise<Flow<string[]>> {
  const { area } = photo;
  if (!area) return { problem: 'nothing' };
  const { frame } = ports;
  const shown = outside ? { ...area, invert: !area.invert } : area;
  const mask = await foundMaskFor({ ...photo, area: shown }, ports);
  if (!mask) return { problem: 'nothing' };
  const room = areaBox(shown, frame);
  const lies = landing(element, pastedSize(element, frame), frame);
  const seen =
    !room ||
    meets(lies, {
      x: room.x * frame.width,
      y: room.y * frame.height,
      width: room.width * frame.width,
      height: room.height * frame.height,
    });
  const at = seen
    ? null
    : { x: room.x + room.width / 2, y: room.y + room.height / 2 };
  return guarded(
    photo,
    { also: (now) => areaReads(now, area) },
    (now) => {
      const pasted = pasteElement(now, element, frame, { whole, at });
      const on = settle(now, pasted);
      const grouped = groupIntoBoard(on, pasted.result, name);
      const host =
        grouped?.selection.kind === 'step'
          ? grouped.steps.find(
              ({ id }) =>
                grouped.selection.kind === 'step' &&
                id === grouped.selection.stepId,
            )
          : undefined;
      if (!grouped || !host?.groupId) return null;
      const held = settle(on, grouped);
      const masked = maskWithArea(held, {
        ids: [host.groupId],
        mask: (step) =>
          mask.kind === 'area'
            ? { kind: 'area', area: maskOnLayer(held, step, mask.area) }
            : mask,
      });
      if (!masked) return null;
      return {
        ...pasted,
        label: outside
          ? 'Paste outside the selection'
          : 'Paste inside the selection',
        steps: masked.steps,
        groups: masked.groups ?? held.groups,
      };
    },
    mask.kind === 'pixels' ? [mask.assetId] : [],
  );
}

/**
 * Illustrator's Paste on All Artboards: on every page as far from its
 * corner as it was from that of the page it was on. `there` is a page it
 * still is on, which is left as it is. Null with no pages to put it on.
 */
export function pasteOnPages(
  photo: PhotoDocument,
  element: Element,
  frame: Size,
  { whole, still }: { whole: boolean; still: boolean },
): Edit<string[]> | null {
  const boards = artboardsOf(photo)?.boards ?? [];
  const by = pastedSize(element, frame);
  const lies = landing(element, by, frame);
  const middle = { x: lies.x + lies.width / 2, y: lies.y + lies.height / 2 };
  const own = boards.find(
    ({ x, y, width, height }) =>
      middle.x >= x &&
      middle.x < x + width &&
      middle.y >= y &&
      middle.y < y + height,
  );
  const from = own ?? { x: 0, y: 0 };
  const made: string[] = [];
  const edit = chained(
    photo,
    boards
      .filter((board) => !(still && board === own))
      .map((board) => (now) => {
        const pasted = pasteElement(now, element, frame, {
          whole,
          at: {
            x: (board.x + middle.x - from.x) / frame.width,
            y: (board.y + middle.y - from.y) / frame.height,
          },
        });
        made.push(...pasted.result);
        return pasted;
      }),
  );
  return edit && { ...edit, label: 'Paste on every page', result: made };
}
