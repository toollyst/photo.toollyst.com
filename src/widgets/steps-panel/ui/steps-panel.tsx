'use client';

import { valuesOf } from '@photo/engine';
import { getTool, presets } from '@photo/tools';
import {
  BookmarkIcon,
  ChevronRightIcon,
  DiamondIcon,
  GripVerticalIcon,
  ImageIcon,
  LayersIcon,
  ListOrderedIcon,
  PlusIcon,
} from 'lucide-react';
import Image from 'next/image';
import { Fragment, useEffect, useState } from 'react';
import {
  inputAt,
  isStepOn,
  outputOf,
  type Photo,
  type PhotoResults,
  type Selection,
  type Step,
  stepRows,
  usePhotoStore,
} from '@/src/entities/photo';
import { AddLayerMenu } from '@/src/features/add-layer';
import {
  CopyStepsButton,
  currentStepDrag,
  endStepDrag,
  GroupActions,
  StepActions,
  startStepDrag,
} from '@/src/features/edit-steps';
import { SavePresetButton, SavePresetDialog } from '@/src/features/presets';
import {
  formatBytes,
  formatDimensions,
  formatImageType,
  percentChange,
} from '@/src/shared/lib/format';
import { cn } from '@/src/shared/lib/utils';
import { IconButton } from '@/src/shared/ui/icon-button';
import { Panel } from '@/src/shared/ui/panel';
import { ButtonGroup } from '@/src/shared/ui/shadcn/button-group';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/src/shared/ui/shadcn/empty';

import { type StepsOrder, useStepsOrder } from '../model/order';
import { BlendBar } from './blend-bar';

type DropMark = { key: string; edge: 'before' | 'after' } | null;

type StepsPanelProps = {
  className?: string;
  style?: React.CSSProperties;
  /** Called after a row is selected, e.g. to show the canvas on phones. */
  onSelect?: () => void;
  /** Called by "Add a tool", e.g. to reveal the Tools window. */
  onAddTool?: () => void;
  /** Called after "Add layer" added a step with this tool. */
  onLayerAdded?: (toolId: string) => void;
};

const isSelected = (selection: Selection, key: string) =>
  selection.kind === 'step'
    ? selection.stepId === key
    : selection.kind === 'group'
      ? selection.groupId === key
      : selection.kind === key;

/** Hidden when the Steps window is narrow, so step names keep one line. */
function Thumb({ src }: { src: string }) {
  return (
    <span className="relative h-6.5 w-9 shrink-0 overflow-hidden rounded-md border bg-checkerboard @max-[19rem]:hidden">
      <Image src={src} alt="" fill unoptimized className="object-cover" />
    </span>
  );
}

function Delta({ from, to }: { from: number; to: number }) {
  const change = percentChange(from, to);
  return (
    <span
      className={cn(
        'rounded px-1 font-mono text-[10.5px]',
        change <= 0
          ? 'bg-success/10 text-success'
          : 'bg-warning/10 text-warning',
      )}
    >
      {change > 0 ? '+' : ''}
      {change}%
    </span>
  );
}

/** Shows where a dragged step or tool will land. */
const dropClass =
  'relative data-[drop=after]:after:absolute data-[drop=after]:after:inset-x-1 data-[drop=after]:after:-bottom-px data-[drop=after]:after:h-0.5 data-[drop=after]:after:rounded-full data-[drop=after]:after:bg-brand data-[drop=before]:before:absolute data-[drop=before]:before:inset-x-1 data-[drop=before]:before:-top-px data-[drop=before]:before:h-0.5 data-[drop=before]:before:rounded-full data-[drop=before]:before:bg-brand';

const rowClass = `${dropClass} flex items-center rounded-xl transition-colors hover:bg-muted aria-[current=true]:bg-brand/10`;

const mainClass =
  'flex min-w-0 flex-1 items-center gap-2 rounded-xl py-1.5 pr-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40';

function Pipeline({
  photo,
  results,
  onSelect,
  onAddTool,
  onLayerAdded,
}: {
  photo: Photo;
  results: PhotoResults | undefined;
  onSelect?: () => void;
  onAddTool?: () => void;
  onLayerAdded?: (toolId: string) => void;
}) {
  const [mark, setMark] = useState<DropMark>(null);
  const layers = useStepsOrder((s) => s.order) === 'layers';
  const { select, moveStep, insertStep, moveGroupTo } =
    usePhotoStore.getState();
  const count = photo.steps.length;

  const choose = (selection: Selection) => {
    select(photo.id, selection);
    onSelect?.();
  };

  /**
   * Where a drop on this row would land, as an insert position in the steps:
   * `upper` for the top half of the row, `lower` for the bottom half. The
   * edge is where the mark shows, so it follows the screen, not the order.
   */
  const target = (
    event: React.DragEvent,
    key: string,
    upper: number,
    lower: number,
  ) => {
    const drag = currentStepDrag();
    if (!drag) return null;
    if (drag.kind !== 'tool' && drag.photoId !== photo.id) return null;
    // Source is first: under the rows in Layers, above them in Steps.
    if (key === 'source')
      return drag.kind === 'tool'
        ? { edge: layers ? ('before' as const) : ('after' as const), at: 0 }
        : null;
    if (key === 'end')
      return {
        edge: layers ? ('after' as const) : ('before' as const),
        at: count,
      };
    const rect = event.currentTarget.getBoundingClientRect();
    const top = event.clientY < rect.top + rect.height / 2;
    return {
      edge: top ? ('before' as const) : ('after' as const),
      at: top ? upper : lower,
    };
  };

  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const rows = stepRows(photo);
  // Which groups are open is this tab's view state: never saved, never undone.
  const toggle = (groupId: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(groupId)) next.delete(groupId);
      else next.add(groupId);
      return next;
    });

  const dropProps = (key: string, upper: number, lower: number) => ({
    'data-drop': mark?.key === key ? mark.edge : undefined,
    onDragOver: (event: React.DragEvent) => {
      const hit = target(event, key, upper, lower);
      if (!hit) return;
      event.preventDefault();
      if (mark?.key !== key || mark.edge !== hit.edge)
        setMark({ key, edge: hit.edge });
    },
    onDragLeave: () => setMark(null),
    onDrop: (event: React.DragEvent) => {
      const hit = target(event, key, upper, lower);
      const drag = currentStepDrag();
      setMark(null);
      endStepDrag();
      if (!hit || !drag) return;
      event.preventDefault();
      if (drag.kind === 'tool') {
        insertStep(photo.id, drag.toolId, hit.at, drag.values);
        onSelect?.();
      } else if (drag.kind === 'group') {
        moveGroupTo(photo.id, drag.groupId, hit.at);
      } else {
        const to = hit.at > drag.index ? hit.at - 1 : hit.at;
        moveStep(photo.id, drag.index, to);
      }
    },
  });

  const renderStep = (step: Step, index: number, inner: boolean) => {
    const tool = getTool(step.toolId);
    const result = results?.steps[step.id];
    const Icon = tool?.icon ?? ListOrderedIcon;
    const name = tool?.name ?? 'Unavailable tool';
    const on = isStepOn(photo, step);
    const detail = !on
      ? 'bypassed'
      : (result?.error ??
        result?.summary ??
        (tool ? tool.summarize(valuesOf(tool, step)) : ''));
    return (
      <li
        key={step.id}
        draggable
        aria-current={isSelected(photo.selection, step.id)}
        onDragStart={(event) =>
          startStepDrag(event, { kind: 'step', photoId: photo.id, index })
        }
        onDragEnd={() => {
          endStepDrag();
          setMark(null);
        }}
        className={cn(rowClass, 'group/step', inner && 'ml-5')}
        {...(layers
          ? dropProps(step.id, index + 1, index)
          : dropProps(step.id, index, index + 1))}
      >
        <span
          className="grid w-4 shrink-0 cursor-grab place-items-center text-muted-foreground/70"
          aria-hidden="true"
        >
          <GripVerticalIcon className="size-3.5" />
        </span>
        <button
          type="button"
          className={mainClass}
          onClick={() => choose({ kind: 'step', stepId: step.id })}
        >
          <Thumb
            src={result?.thumbUrl ?? inputAt(photo, results, index).thumbUrl}
          />
          <span className={cn('min-w-0 flex-1', !on && 'opacity-55')}>
            <span className="flex items-center gap-1.5 text-sm font-medium">
              <Icon className="size-3.5 text-muted-foreground" />
              <span className={cn('whitespace-nowrap', !on && 'line-through')}>
                {name}
              </span>
            </span>
            <span
              className={cn(
                'block font-mono text-[11px] text-muted-foreground',
                // Errors are sentences and wrap; summaries are labels.
                result?.error
                  ? 'text-destructive [overflow-wrap:anywhere]'
                  : 'whitespace-nowrap',
              )}
            >
              {detail}
            </span>
          </span>
        </button>
        <StepActions
          photoId={photo.id}
          index={index}
          name={name}
          enabled={step.enabled}
        />
      </li>
    );
  };

  // Newest on top in Layers: rows turn over, and a group's steps with them.
  const inOrder = <T,>(items: T[]) => (layers ? [...items].reverse() : items);

  const sourceRow = (
    <li
      aria-current={isSelected(photo.selection, 'source')}
      className={rowClass}
      {...dropProps('source', 0, 0)}
    >
      <button
        type="button"
        className={cn(mainClass, 'pl-4')}
        onClick={() => choose({ kind: 'source' })}
      >
        <Thumb src={photo.source.thumbUrl} />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 text-sm font-medium">
            <ImageIcon className="size-3.5 text-muted-foreground" />
            Source
          </span>
          <span className="block font-mono text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
            {formatImageType(photo.source.type)} ·{' '}
            {formatDimensions(photo.source.width, photo.source.height)} ·{' '}
            {formatBytes(photo.source.size)}
          </span>
        </span>
      </button>
    </li>
  );

  const endRow = (
    <li
      className={cn(dropClass, layers ? 'pb-1' : 'pt-1')}
      {...dropProps('end', count, count)}
    >
      <div className="grid grid-cols-2 gap-1">
        <button
          type="button"
          onClick={onAddTool}
          className="flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:border-brand/50 hover:bg-brand/5 hover:text-brand focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <PlusIcon className="size-3.5" />
          Add a tool
        </button>
        <AddLayerMenu photo={photo} onAdded={onLayerAdded} />
      </div>
      <SavePresetButton photo={photo} className="mt-1" />
      <CopyStepsButton photo={photo} className="mt-1" />
    </li>
  );

  return (
    <>
      {layers ? <BlendBar photo={photo} /> : null}
      <ol
        className="@container grid grid-cols-1 gap-0.5"
        aria-label={`${photo.name} ${layers ? 'layers' : 'steps'}`}
      >
        {layers ? endRow : sourceRow}
        {inOrder(
          rows.map((row) => {
            if (row.kind === 'step')
              return renderStep(row.step, row.index, false);
            const { group, start, end } = row;
            // A tool's group starts open, so its text layer is in view.
            const open = expanded.has(group.id) !== !!group.toolId;
            const Icon =
              (group.toolId ? getTool(group.toolId)?.icon : undefined) ??
              presets.find((preset) => preset.id === group.presetId)?.icon ??
              BookmarkIcon;
            const size = end - start + 1;
            return (
              <Fragment key={group.id}>
                <li
                  draggable
                  aria-current={isSelected(photo.selection, group.id)}
                  onDragStart={(event) =>
                    startStepDrag(event, {
                      kind: 'group',
                      photoId: photo.id,
                      groupId: group.id,
                    })
                  }
                  onDragEnd={() => {
                    endStepDrag();
                    setMark(null);
                  }}
                  className={cn(rowClass, 'group/step')}
                  {...(layers
                    ? dropProps(group.id, end + 1, open ? end + 1 : start)
                    : dropProps(group.id, start, open ? start : end + 1))}
                >
                  <button
                    type="button"
                    aria-expanded={open}
                    aria-label={`${open ? 'Hide' : 'Show'} the steps in ${group.name}`}
                    onClick={() => toggle(group.id)}
                    className="grid size-4 shrink-0 place-items-center rounded text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40"
                  >
                    <ChevronRightIcon
                      className={cn(
                        'size-3.5 transition-transform motion-reduce:transition-none',
                        open && 'rotate-90',
                      )}
                    />
                  </button>
                  <button
                    type="button"
                    className={mainClass}
                    onClick={() => choose({ kind: 'group', groupId: group.id })}
                  >
                    <Thumb src={inputAt(photo, results, end + 1).thumbUrl} />
                    <span
                      className={cn(
                        'min-w-0 flex-1',
                        !group.enabled && 'opacity-55',
                      )}
                    >
                      <span className="flex items-center gap-1.5 text-sm font-medium">
                        <Icon className="size-3.5 shrink-0 text-muted-foreground" />
                        <span
                          className={cn(
                            '[overflow-wrap:anywhere]',
                            !group.enabled && 'line-through',
                          )}
                        >
                          {group.name}
                        </span>
                      </span>
                      <span className="block font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                        {group.enabled
                          ? `${group.toolId ? 'Tool' : 'Recipe'} · ${size} ${size === 1 ? 'step' : 'steps'}`
                          : 'bypassed'}
                      </span>
                    </span>
                  </button>
                  <GroupActions
                    photoId={photo.id}
                    groupId={group.id}
                    name={group.name}
                    enabled={group.enabled}
                  />
                </li>
                {open
                  ? inOrder(
                      photo.steps
                        .slice(start, end + 1)
                        .map((step, i) => renderStep(step, start + i, true)),
                    )
                  : null}
              </Fragment>
            );
          }),
        )}
        {layers ? sourceRow : endRow}
      </ol>
    </>
  );
}

function OutputRow({
  photo,
  results,
}: {
  photo: Photo;
  results: PhotoResults | undefined;
}) {
  const computing = usePhotoStore((s) => s.computing[photo.id] ?? false);
  const output = outputOf(photo, results);
  return (
    <div className="shrink-0 border-t px-2 py-1.5">
      <div
        aria-current={isSelected(photo.selection, 'output')}
        className={rowClass}
      >
        <button
          type="button"
          className={cn(mainClass, 'pl-4')}
          onClick={() =>
            usePhotoStore.getState().select(photo.id, { kind: 'output' })
          }
        >
          <Thumb src={output.thumbUrl} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-sm font-semibold">
              <DiamondIcon className="size-3.5 text-brand" />
              Output
              {computing ? (
                <span className="size-2.5 animate-spin rounded-full border-[1.5px] border-brand border-r-transparent" />
              ) : null}
            </span>
            <span className="flex flex-wrap items-center gap-x-1.5 font-mono text-[11px] text-muted-foreground [overflow-wrap:anywhere]">
              {formatDimensions(output.width, output.height)} ·{' '}
              {formatImageType(output.type)} · {formatBytes(output.size)}
              {output !== photo.source ? (
                <Delta from={photo.source.size} to={output.size} />
              ) : null}
            </span>
          </span>
        </button>
      </div>
    </div>
  );
}

/** Steps in the order they run, or as layers with the newest on top. */
function OrderSwitch({ order }: { order: StepsOrder }) {
  const { setOrder } = useStepsOrder.getState();
  const pressed = 'aria-pressed:bg-brand/10 aria-pressed:text-brand';
  return (
    <ButtonGroup aria-label="Show steps as">
      <IconButton
        label="Steps: first to last"
        icon={<ListOrderedIcon />}
        aria-pressed={order === 'steps'}
        className={pressed}
        onClick={() => setOrder('steps')}
      />
      <IconButton
        label="Layers: newest on top"
        icon={<LayersIcon />}
        aria-pressed={order === 'layers'}
        className={pressed}
        onClick={() => setOrder('layers')}
      />
    </ButtonGroup>
  );
}

export function StepsPanel({
  className,
  style,
  onSelect,
  onAddTool,
  onLayerAdded,
}: StepsPanelProps) {
  const photo = usePhotoStore((s) =>
    s.activeId ? s.photos[s.activeId] : undefined,
  );
  const results = usePhotoStore((s) =>
    s.activeId ? s.results[s.activeId] : undefined,
  );

  const order = useStepsOrder((s) => s.order);
  useEffect(() => useStepsOrder.getState().load(), []);

  return (
    <Panel
      title="Steps"
      className={className}
      style={style}
      actions={photo ? <OrderSwitch order={order} /> : null}
      footer={photo ? <OutputRow photo={photo} results={results} /> : null}
    >
      {photo ? (
        <Pipeline
          photo={photo}
          results={results}
          onSelect={onSelect}
          onAddTool={onAddTool}
          onLayerAdded={onLayerAdded}
        />
      ) : (
        <Empty className="p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ListOrderedIcon />
            </EmptyMedia>
            <EmptyTitle>No photo selected</EmptyTitle>
            <EmptyDescription>
              Tools you apply to a photo show up here in order.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      <SavePresetDialog />
    </Panel>
  );
}
