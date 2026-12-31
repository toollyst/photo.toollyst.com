'use client';

import {
  cn,
  type HeldTool,
  listedRows,
  msg,
  type Photo,
  putDown,
  useHeldTool,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { type ComponentType, useRef } from 'react';

import { useBox } from '../../../shared/lib/use/use-box';
import { useFinger } from '../../../shared/lib/use/use-finger';
import { useStill } from '../../../shared/lib/use/use-still';
import {
  COLUMN,
  columnWidth,
  HISTORY_MIN,
  LAYERS,
  layersHeight,
  setColumnWidth,
  setHistoryHeight,
  setLayersHeight,
  TABS,
  toolWithOptions,
  useColumn,
} from '../../../shared/model/column';
import { useLayerList } from '../../../shared/model/layer-list';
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
  /** The photo's layers and its history, as wide as they are given. */
  top: ComponentType<{ photo: Photo; className?: string }>;
};

/** Whether the layers have all of the column: asked for, and no tool's options are to be seen. */
function useOnlyList(tool: HeldTool | null) {
  const tall = useLayerList((s) => s.tall);
  const layers = useColumn((s) => s.tab === 'layers');
  return tall && layers && !tool;
}

/** How tall the top is, and what drags it: the layers and the history each their own. */
function useTop(photo: Photo) {
  const history = useColumn((s) => s.tab === 'history');
  const given = useColumn((s) => s.layers);
  const kept = useColumn((s) => s.history);
  const tabs = useFinger() ? TABS.finger : TABS.mouse;
  if (!history) {
    const layers = given ?? layersHeight(listedRows(photo, []).length);
    return {
      css: `${layers + tabs}px`,
      height: layers + tabs,
      label: msg('Height of the layers'),
      min: LAYERS.min + tabs,
      set: (height: number) => setLayersHeight(height - tabs),
      reset: () => setLayersHeight(null),
    };
  }
  return {
    css: kept === null ? '50%' : `${kept}px`,
    height: kept,
    label: msg('Height of the history'),
    min: HISTORY_MIN,
    set: setHistoryHeight,
    reset: () => setHistoryHeight(null),
  };
}

/**
 * The column on the right, all of what is selected and nothing else: the
 * layers on top (or the history), then what it is about, the tools, and its values. Fixed
 * there, its width dragged; the photo beside it never moves for what it
 * shows. While something is dragged on the photo it stays as it was.
 */
export function Column({
  photo: now,
  windowWidth,
  top: Top,
}: ColumnProps & { windowWidth: number }) {
  const t = useT();
  const kept = useColumn((s) => s.width);
  const onTop = useRef<HTMLDivElement>(null);
  const shown = useBox(onTop);
  const width = columnWidth(kept, windowWidth);
  const photo = useStill(now);
  const { css, height, label, min, set, reset } = useTop(photo);
  const tool = toolWithOptions(useHeldTool(photo.id));
  const only = useOnlyList(tool);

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
        ref={onTop}
        style={{ height: only ? '100%' : `min(${css}, 100% - ${REST}px)` }}
        className="flex min-h-19 shrink-0 flex-col"
      >
        <Top photo={photo} className="flex-1" />
      </div>
      <div className={cn('relative', only && 'hidden')}>
        <Edge
          along="y"
          label={t(label)}
          value={height ?? shown?.height ?? min}
          min={min}
          max={1200}
          onChange={set}
          onReset={reset}
        />
      </div>
      {only ? null : (
        <>
          <Title
            photo={photo}
            tool={tool}
            end={<BackToValues photoId={photo.id} tool={tool} />}
            className="border-t"
          />
          <ToolRow photo={photo} className="px-2.5" />
          <Values photo={photo} tool={tool} />
        </>
      )}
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
export function ColumnBelow({ photo: now, top: Top }: ColumnProps) {
  const t = useT();
  const photo = useStill(now);
  const tool = toolWithOptions(useHeldTool(photo.id));
  const only = useOnlyList(tool);
  return (
    <aside
      data-column
      aria-label={t('Properties')}
      style={{ height: BELOW }}
      className="flex shrink-0 border-t bg-sidebar"
    >
      <Top
        photo={photo}
        className={only ? 'flex-1' : 'w-55 shrink-0 border-r'}
      />
      <div className={cn('flex min-w-0 flex-1 flex-col', only && 'hidden')}>
        <div className="flex shrink-0 items-center pr-2.5">
          <Title
            photo={photo}
            tool={tool}
            end={<BackToValues photoId={photo.id} tool={tool} />}
            className="min-w-0 flex-1"
          />
          {/* Room for the tile a layer's mask or a selection adds, so the name beside it stays as wide. */}
          <ToolRow photo={photo} className="min-w-59" />
        </div>
        <Values photo={photo} tool={tool} />
      </div>
    </aside>
  );
}
