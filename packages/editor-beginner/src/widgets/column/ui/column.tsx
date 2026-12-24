'use client';

import { type Photo, toolOf, useHeldTool, useT, useTools } from '@photo/editor';
import { type ComponentType, useState } from 'react';

import { ownPartFor } from '../../../shared/lib/own-parts';
import {
  COLUMN,
  columnWidth,
  LAYERS,
  setColumnWidth,
  setLayersHeight,
  useColumn,
} from '../../../shared/model/column';
import { useTarget } from '../../../shared/model/looking';
import { useOpenedView } from '../../../shared/model/opened-view';
import { Edge } from './edges';
import { Title } from './title';
import { ToolRow } from './tool-row';
import { Values } from './values';

/** What the layers leave the rest: the title, the tools, and 240 px of values. */
const REST = 44 + 52 + 240;

/**
 * The column on the right, all of what is selected and nothing else: the
 * layers on top, then what it is about, the tools, and its values. Fixed
 * there, its width dragged; the photo beside it never moves for what it
 * shows. While something is dragged on the photo it stays as it was: drawn
 * at every move, it would take the better part of the time the photo has to
 * follow the hand.
 */
export function Column({
  photo: now,
  windowWidth,
  layers: Layers,
}: {
  photo: Photo;
  windowWidth: number;
  /** The photo's layers, as wide as the column. */
  layers: ComponentType<{ photo: Photo; column: true; className?: string }>;
}) {
  const t = useT();
  const kept = useColumn((s) => s.width);
  const height = useColumn((s) => s.layers);
  const width = columnWidth(kept, windowWidth);
  const dragging = useTools((s) => s.dragging);
  const [before, setBefore] = useState(now);
  if (!dragging && before !== now) setBefore(now);
  const photo = dragging ? before : now;
  const held = useHeldTool(photo.id);
  const { target } = useTarget(photo);
  const tool = toolOf(held);
  const view = useOpenedView(photo.id);
  // What its values are of, by kind.
  const bar =
    tool?.kind === 'held' && tool.Options
      ? tool.id
      : target.kind === 'step'
        ? (ownPartFor(target.step, photo)?.id ?? 'effect')
        : target.kind;

  return (
    <aside
      data-column
      aria-label={t('Properties')}
      style={{ width }}
      className="relative flex min-h-0 shrink-0 flex-col border-l bg-sidebar"
    >
      <Edge
        along="x"
        label={t('Width of the properties')}
        value={width}
        min={COLUMN.min}
        max={COLUMN.max}
        onChange={setColumnWidth}
        onReset={() => setColumnWidth(null)}
      />
      <div
        style={{ height: `min(${height}px, 100% - ${REST}px)` }}
        className="flex min-h-11 shrink-0 flex-col"
      >
        <Layers photo={photo} column className="flex-1" />
      </div>
      <div className="relative">
        <Edge
          along="y"
          label={t('Height of the layers')}
          value={height}
          min={LAYERS.min}
          max={1200}
          onChange={setLayersHeight}
          onReset={() => setLayersHeight(LAYERS.usual)}
        />
      </div>
      <Title photo={photo} />
      <ToolRow photoId={photo.id} />
      <div
        data-bar={bar}
        // Another thing's values start at their top.
        key={`${bar} ${target.kind === 'step' ? target.step.id : ''} ${view}`}
        className="min-h-0 flex-1 overflow-y-auto px-4 pt-1 pb-4 pr-2 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
      >
        <Values photo={photo} />
      </div>
    </aside>
  );
}
