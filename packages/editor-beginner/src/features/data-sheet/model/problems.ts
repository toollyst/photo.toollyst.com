import {
  type CellProblem,
  type DataSet,
  type DocumentVariable,
  rowProblems,
} from '@photo/doc';
import {
  layerFrame,
  type Photo,
  rowDocument,
  sheetPicture,
  useSheetFiles,
} from '@photo/editor';
import { useEffect, useState } from 'react';

import { textRoom } from '../../../shared/model/tools/text-room';
import { lettersHere } from '../../../shared/model/tools/typing';

/*
 * What of a sheet won't come out as it says, found before anything is made:
 * a picture that isn't there, a word that is neither yes nor no, words
 * with no room on the layer they go to, or made tiny to have it. Each row is laid out as it would be
 * drawn, a little at a time: a sheet may have thousands.
 */

export type Problem =
  | CellProblem
  /** Letters that have no room, and aren't in the picture. */
  | { hidden: number }
  /** Letters made this small to fit their box, in % of the design's. */
  | { smaller: number };
export type RowProblems = ReadonlyMap<string, Problem>;

const NO_COLUMNS: readonly DocumentVariable[] = [];

/** Letters under half as large as the design's are told: few would mean that. */
const SMALL = 0.5;

/** How long a row's look may go on before the hand has its turn, in ms. */
const SLICE = 8;

function problemsOf(photo: Photo, row: DataSet): RowProblems {
  const found = new Map<string, Problem>(
    rowProblems(photo, row, (word) => sheetPicture(photo.id, word) !== null),
  );
  const texts = (photo.variables?.list ?? NO_COLUMNS).filter(
    ({ kind, layer, id }) =>
      kind === 'text' && layer && row.values[id] && !found.has(id),
  );
  if (!texts.length) return found;
  const as: Photo = { ...photo, ...rowDocument(photo, row.id) };
  const frame = layerFrame(photo);
  for (const { id, layer } of texts) {
    const step = as.steps.find((each) => each.id === layer);
    if (!step) continue;
    const { hidden } = textRoom(as, step, frame);
    if (hidden) {
      found.set(id, { hidden });
      continue;
    }
    const design = photo.steps.find((each) => each.id === layer);
    const before = design && lettersHere(photo, design, frame)?.px;
    const now = lettersHere(as, step, frame)?.px;
    if (before && now && now < before * SMALL) {
      found.set(id, { smaller: Math.round((100 * now) / before) });
    }
  }
  return found;
}

/** What of each row won't come out, by row; `done` once all were looked at. */
export function useSheetProblems(photo: Photo): {
  problems: ReadonlyMap<string, RowProblems>;
  done: boolean;
} {
  const files = useSheetFiles((s) => s.of[photo.id]);
  const [found, setFound] = useState<{
    problems: ReadonlyMap<string, RowProblems>;
    done: boolean;
  }>({ problems: new Map(), done: false });
  // biome-ignore lint/correctness/useExhaustiveDependencies: the files a cell may name, read by `sheetPicture`
  useEffect(() => {
    let live = true;
    setFound((before) => (before.done ? { ...before, done: false } : before));
    const rows = photo.variables?.sets ?? [];
    void (async () => {
      const problems = new Map<string, RowProblems>();
      let until = performance.now() + SLICE;
      for (const row of rows) {
        const its = problemsOf(photo, row);
        if (its.size) problems.set(row.id, its);
        if (performance.now() < until) continue;
        await new Promise((next) => setTimeout(next, 0));
        if (!live) return;
        until = performance.now() + SLICE;
      }
      if (live) setFound({ problems, done: true });
    })();
    return () => {
      live = false;
    };
  }, [photo, files]);
  return found;
}
