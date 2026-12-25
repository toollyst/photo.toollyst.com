import type { OwnWords } from '@photo/doc';

import {
  type DevelopRow,
  developGroups,
  PROFILE,
  PROFILE_AMOUNT,
  rowsOf,
  startOf,
} from './groups';

/** What the panel calls each of its values, by layer and value. */
let words: Map<string, OwnWords> | null = null;

const keyOf = (toolId: string, key: string) => `${toolId} ${key}`;

function allWords(): Map<string, OwnWords> {
  const all = new Map<string, OwnWords>();
  const put = (row: DevelopRow, group?: string) =>
    all.set(keyOf(row.toolId, row.key), {
      name: row.name,
      start: startOf(row),
      ...(group ? { group } : {}),
    });
  for (const raw of [false, true]) {
    for (const inGray of [false, true]) {
      for (const group of developGroups(raw, inGray)) {
        for (const row of rowsOf(group)) put(row, group.label);
      }
    }
  }
  put(PROFILE);
  put(PROFILE_AMOUNT);
  return all;
}

/** What the panel calls one of the photo's own values, its group, and where it starts there: how the history tells of it. */
export function ownWords(toolId: string, key: string): OwnWords | undefined {
  words ??= allWords();
  return words.get(keyOf(toolId, key));
}
