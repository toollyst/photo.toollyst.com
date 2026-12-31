import {
  type Area,
  AS_OPENED,
  autoEdge,
  type Person,
  type Rect,
} from '@photo/engine';

import { areaJob } from '../area/area';
import type { PhotoDocument } from '../document';
import type { PhotoPorts } from '../flows';

/*
 * Who a face or a body found on the photo is of, as pixels a layer that
 * moves them keeps (`person`): they move, and what is behind them stays.
 * The people and their soft edge come from the window's models.
 */

/** Who someone is of: the pixels kept, and the asset made for them. */
export type PersonKept = { area: Area; asset: string };

/** What finding someone asks of the window. */
export type PersonPorts = Pick<PhotoPorts, 'people' | 'maskAsset' | 'frame'>;

const overlap = (a: Rect, b: Rect) => {
  const across = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const down = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return across > 0 && down > 0 ? across * down : 0;
};

const holds = ({ x, y, width, height }: Rect, at: { x: number; y: number }) =>
  at.x >= x && at.x <= x + width && at.y >= y && at.y <= y + height;

/**
 * Which of the people found a face or a body is of (its index): whose face
 * is most where `head` is; else, of those with none found, who is most
 * where `box` is. Null when no one is there.
 */
export function personOf(
  people: readonly Person[],
  { head, box }: { head: Rect; box: Rect },
): number | null {
  const middle = { x: head.x + head.width / 2, y: head.y + head.height / 2 };
  let [most, who]: [number, number | null] = [0, null];
  people.forEach((person, index) => {
    const share = person.head ? overlap(person.head, head) : 0;
    if (share > most) [most, who] = [share, index];
  });
  if (who !== null) return who;
  people.forEach((person, index) => {
    if (person.head || !holds(person.box, middle)) return;
    const share = overlap(person.box, box);
    if (share > most) [most, who] = [share, index];
  });
  return who;
}

/** The pixels of someone found, with the soft edge that suits it: hair by hair. Null when there are none. */
export async function keptPerson(
  photo: PhotoDocument,
  { people, person }: { people: readonly Person[]; person: number },
  { maskAsset, frame }: Pick<PersonPorts, 'maskAsset' | 'frame'>,
): Promise<PersonKept | null> {
  // As the photo was opened: what is on it, or done to it, isn't them.
  const seen = { upTo: AS_OPENED };
  const area: Area = {
    parts: [
      {
        op: 'add',
        shape: {
          kind: 'people',
          person,
          parts: ['person'],
          box: people[person].box,
          ...seen,
        },
      },
    ],
    feather: 0,
    invert: false,
  };
  const edge = { kind: 'edge', even: 0, contrast: 0, move: 0 } as const;
  const job = areaJob(photo, {
    ...area,
    modify: [{ ...edge, ...autoEdge(area, frame), ...seen }],
  });
  const made = job && (await maskAsset(job));
  if (!made) return null;
  const { assetId: asset, bounds } = made;
  const shape = {
    kind: 'pixels',
    asset,
    ...(bounds ? { bounds } : {}),
  } as const;
  return {
    asset,
    area: { parts: [{ op: 'add', shape }], feather: 0, invert: false },
  };
}

/** Who a face or a body is of, found and kept; null when no one is found there. */
export async function findPerson(
  photo: PhotoDocument,
  of: { head: Rect; box: Rect },
  ports: PersonPorts,
): Promise<PersonKept | null> {
  const people = await ports.people();
  const person = personOf(people, of);
  return person === null ? null : keptPerson(photo, { people, person }, ports);
}
