'use client';

import {
  type HeldTool,
  type Photo,
  putDown,
  useHeldTool,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import type { ComponentType } from 'react';

import { useStill } from '../../../shared/lib/use-still';
import {
  COLUMN,
  columnWidth,
  LAYERS,
  setColumnWidth,
  setLayersHeight,
  toolWithOptions,
  useColumn,
} from '../../../shared/model/column';
import { Edge } from './edges';
import { Title } from './title';
import { ToolRow } from './tool-row';
import { Values } from './values';

/** Puts down a tool that stands where the values are, and they are back. */
function BackToValues({
  photoId,
  tool,
}: {
  photoId: string;
  tool: HeldTool | null;
}) {
  const t = useT();
  if (!tool?.inValues) return null;
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => putDown(photoId)}
      className="shrink-0 pointer-coarse:h-11"
    >
      {t('Done')}
    </Button>
  );
}

/** What the layers leave the rest: the title, the tools, and 240 px of values. */
const REST = 44 + 52 + 240;

type ColumnProps = {
  photo: Photo;
  /** The photo's layers, as wide as they are given. */
  layers: ComponentType<{ photo: Photo; className?: string }>;
};

/**
 * The column on the right, all of what is selected and nothing else: the
 * layers on top, then what it is about, the tools, and its values. Fixed
 * there, its width dragged; the photo beside it never moves for what it
 * shows. While something is dragged on the photo it stays as it was.
 */
export function Column({
  photo: now,
  windowWidth,
  layers: Layers,
}: ColumnProps & { windowWidth: number }) {
  const t = useT();
  const kept = useColumn((s) => s.width);
  const height = useColumn((s) => s.layers);
  const width = columnWidth(kept, windowWidth);
  const photo = useStill(now);
  const tool = toolWithOptions(useHeldTool(photo.id));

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
        <Layers photo={photo} className="flex-1" />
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
      <Title
        photo={photo}
        tool={tool}
        end={<BackToValues photoId={photo.id} tool={tool} />}
        className="border-t"
      />
      <ToolRow photoId={photo.id} className="px-2.5" />
      <Values photo={photo} tool={tool} />
    </aside>
  );
}

/** How tall it is under the photo, its border with it. */
export const BELOW = 340;

/**
 * The same under the photo, in a window taller than wide (a tablet held
 * up): the layers on the left, the rest beside them. Always this tall, and
 * as wide as the window.
 */
export function ColumnBelow({ photo: now, layers: Layers }: ColumnProps) {
  const t = useT();
  const photo = useStill(now);
  const tool = toolWithOptions(useHeldTool(photo.id));
  return (
    <aside
      data-column
      aria-label={t('Properties')}
      style={{ height: BELOW }}
      className="flex shrink-0 border-t bg-sidebar"
    >
      <Layers photo={photo} className="w-55 shrink-0 border-r" />
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center pr-2.5">
          <Title
            photo={photo}
            tool={tool}
            end={<BackToValues photoId={photo.id} tool={tool} />}
            className="min-w-0 flex-1"
          />
          <ToolRow photoId={photo.id} />
        </div>
        <Values photo={photo} tool={tool} />
      </div>
    </aside>
  );
}
