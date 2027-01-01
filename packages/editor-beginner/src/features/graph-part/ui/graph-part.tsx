'use client';

import type { Step } from '@photo/doc';
import { msg, type Photo } from '@photo/editor';
import type { SheetPlace } from '@photo/engine';
import { useState } from 'react';

import type { OwnPart } from '../../../shared/lib/own-parts';
import { GRAPH_TOOL, graphOf } from '../model/sheet';
import { ColumnDesign } from './column-design';
import { SheetBar } from './sheet-bar';
import { SheetTable } from './sheet-table';
import { TypeTiles } from './type-tiles';

/** Its first number: where the hand is before it is anywhere. */
export const START: SheetPlace = { row: 0, column: 0 };

/** What a graph shows first: its kinds, drawn of its own numbers, and the numbers. */
function GraphPart({ photo, step }: { photo: Photo; step: Step }) {
  const graph = graphOf(step);
  const [at, setAt] = useState(START);
  const on = { photoId: photo.id, stepId: step.id, graph };
  return (
    <div className="grid grid-cols-1 gap-2">
      <TypeTiles {...on} />
      <SheetTable {...on} at={at} onAt={setAt} className="max-h-66" />
      <SheetBar {...on} at={at} onAt={setAt} />
      <ColumnDesign photo={photo} step={step} graph={graph} />
    </div>
  );
}

export const graphPart: OwnPart = {
  id: 'graph',
  name: msg('Graph'),
  when: ({ toolId }) => toolId === GRAPH_TOOL,
  Part: GraphPart,
  omit: ['graph', 'data', 'colors', 'design'],
};
