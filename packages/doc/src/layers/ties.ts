import type { PhotoDocument, Step, StepGroup } from '../document';
import type { Edit } from '../edit';
import { listedAs } from '../read';
import { listedOf, ofLayers, withEach } from './layer-list';

/*
 * Photoshop's linked layers: those with the same `tie` are moved, scaled
 * and turned together (`moveAll`), each still in its own place in the
 * order and on its own layer.
 */

type Tied = Pick<PhotoDocument, 'steps' | 'groups'>;

const all = ({ steps, groups }: Tied): (Step | StepGroup)[] => [
  ...Object.values(groups),
  ...steps,
];

const known = new WeakMap<Step[], [Tied['groups'], Map<string, string[]>]>();
/** The layers of each tie, by it; none in most photos. */
function tiesOf(photo: Tied): Map<string, string[]> {
  const before = known.get(photo.steps);
  if (before?.[0] === photo.groups) return before[1];
  const ties = new Map<string, string[]>();
  for (const { id, tie } of all(photo)) {
    if (tie) ties.set(tie, [...(ties.get(tie) ?? []), id]);
  }
  known.set(photo.steps, [photo.groups, ties]);
  return ties;
}

/** The layers that go with `ids`, those left out: as the list has them. */
export function tiedWith(photo: Tied, ids: readonly string[]): string[] {
  const ties = tiesOf(photo);
  if (!ties.size) return [];
  const own = new Set([...ids, ...ids.map((id) => listedAs(photo, id))]);
  const out = new Set<string>();
  for (const members of ties.values()) {
    if (!members.some((id) => own.has(id))) continue;
    for (const id of members) if (!own.has(id)) out.add(id);
  }
  return [...out];
}

/** Whether a listed layer goes with another. */
export const isTied = (photo: Tied, id: string) =>
  tiedWith(photo, [id]).length > 0;

/** Links layers to go together, and with those any of them is linked to already. */
export function tieLayers(
  photo: PhotoDocument,
  ids: readonly string[],
): Edit | null {
  const listed = listedOf(photo, ids);
  if (listed.length < 2) return null;
  const together = [...listed, ...tiedWith(photo, listed)];
  if (together.length === listed.length) {
    const ties = new Set(
      all(photo)
        .filter(({ id }) => listed.includes(id))
        .map(({ tie }) => tie),
    );
    if (ties.size === 1 && !ties.has(undefined)) return null;
  }
  const made = withEach(photo, together, { tie: crypto.randomUUID() });
  return (
    made && {
      label: `Link ${ofLayers(photo, listed)}`,
      ...made,
      selection: photo.selection,
      result: undefined,
    }
  );
}

/** Lets layers go on their own again; one left alone by that has none to go with either. */
export function untieLayers(
  photo: PhotoDocument,
  ids: readonly string[],
): Edit | null {
  const listed = listedOf(photo, ids);
  const free = new Set(listed);
  for (const members of tiesOf(photo).values()) {
    const left = members.filter((id) => !free.has(id));
    if (left.length === 1) free.add(left[0]);
  }
  const made = withEach(photo, [...free], { tie: undefined });
  return (
    made && {
      label: `Unlink ${ofLayers(photo, listed)}`,
      ...made,
      selection: photo.selection,
      result: undefined,
    }
  );
}
