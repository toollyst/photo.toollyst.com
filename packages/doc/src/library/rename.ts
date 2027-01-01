import { exportFileName, type NameFacts } from '../files/export-settings';

/*
 * Lightroom's Rename Photos: many photos named at once from a template, as
 * an export's files are ({name}, {n:3}, {taken} …). The names are the
 * app's: the person's files keep theirs. Pure.
 */

export type RenamedPhoto = { id: string; name: string; next: string };

/** What a name ends with, that says what kind of file it is: ".jpg". */
export const ENDING = /\.[^.\s]{1,10}$/;

/**
 * What each photo will be called, in their order: what its name ends with
 * stays, and two that would be called the same are told apart by a number.
 */
export function renamedPhotos(
  photos: readonly (Omit<NameFacts, 'today'> & { id: string })[],
  { template, start }: { template: string; start: number },
  today: string,
): RenamedPhoto[] {
  const used = new Set<string>();
  return photos.map(({ id, ...facts }, index) => {
    const ending = ENDING.exec(facts.name)?.[0] ?? '';
    const own = facts.name.slice(0, facts.name.length - ending.length);
    const base = exportFileName(
      { template, start, extension: 'lower' },
      { ...facts, name: own, today },
      index,
    );
    let next = `${base}${ending}`;
    for (let n = 2; used.has(next.toLowerCase()); n++) {
      next = `${base}-${n}${ending}`;
    }
    used.add(next.toLowerCase());
    return { id, name: facts.name, next };
  });
}
