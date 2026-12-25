import { byPath } from '@photo/platform';

import type { KeptLut, LutGroup } from '../model/types';

/*
 * How the library shows: the stars, what was used last, then a group a
 * folder. Pure.
 */

export type LutSection = {
  key: string;
  kind: 'starred' | 'recent' | 'group';
  group?: LutGroup;
  luts: KeptLut[];
};

/** As many of the last used as a glance takes in. */
const RECENT = 12;

export const groupKey = ({ path, copy }: LutGroup) =>
  `group:${copy ?? 1}:${path}`;

/** A group's name: its path, told apart from another of the same. */
export const groupName = ({ path, copy }: LutGroup) =>
  copy ? `${path} (${copy})` : path;

/** Whether a LUT has every word of `query` in its name, title or folders. */
export function isFound(lut: KeptLut, query: string): boolean {
  const text = [lut.name, lut.title ?? '', groupName(lut)]
    .join('\n')
    .toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** The library's sections, those with nothing in them left out; `query` leaves only what it finds. */
export function lutSections(
  luts: readonly KeptLut[],
  query = '',
): LutSection[] {
  const found = query.trim()
    ? luts.filter((lut) => isFound(lut, query.trim()))
    : luts;
  const groups = new Map<string, LutSection & { group: LutGroup }>();
  for (const lut of found) {
    const { path, copy } = lut;
    const key = groupKey(lut);
    let section = groups.get(key);
    if (!section) {
      section = { key, kind: 'group', group: { path, copy }, luts: [] };
      groups.set(key, section);
    }
    section.luts.push(lut);
  }
  // Folders in the order they came, each by its files' names.
  for (const { luts: inside } of groups.values()) {
    inside.sort((a, b) => byPath(a.name, b.name));
  }
  const starred = found
    .filter((lut) => lut.star)
    .sort((a, b) => byPath(a.name, b.name));
  const recent = found
    .filter((lut) => lut.usedAt !== undefined)
    .sort((a, b) => (b.usedAt ?? 0) - (a.usedAt ?? 0))
    .slice(0, RECENT);
  const sections: LutSection[] = [
    { key: 'starred', kind: 'starred', luts: starred },
    { key: 'recent', kind: 'recent', luts: recent },
    ...groups.values(),
  ];
  return sections.filter((section) => section.luts.length > 0);
}
