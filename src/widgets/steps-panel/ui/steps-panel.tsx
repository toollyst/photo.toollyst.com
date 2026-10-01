'use client';

import { valuesOf } from '@photo/engine';
import { getTool, presets } from '@photo/tools';
import {
  BookmarkIcon,
  ChevronRightIcon,
  DiamondIcon,
  GripVerticalIcon,
  ImageIcon,
  ListOrderedIcon,
  PlusIcon,
  SquareStackIcon,
} from 'lucide-react';
import Image from 'next/image';
import { Fragment, useEffect, useState } from 'react';
import {
  BOARD_TOOL,
  groupSpan,
  inputAt,
  isStepOn,
  outputOf,
  type Photo,
  type PhotoResults,
  type Selection,
  type Step,
  type StepRow,
  stepRows,
  usePhotoStore,
  zoneSpans,
} from '@/src/entities/photo';
import { AddLayerMenu } from '@/src/features/add-layer';
import {
  CopyStepsButton,
  currentStepDrag,
  endStepDrag,
  GroupActions,
  StepActions,
  startStepDrag,
  usePicked,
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
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/src/shared/ui/shadcn/empty';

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

/** Hidden when the Layers window is narrow, so layer names keep one line. */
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

const rowClass = `${dropClass} flex items-center rounded-xl transition-colors hover:bg-muted aria-[current=true]:bg-brand/10 data-picked:bg-brand/10`;

const NONE: string[] = [];

/** Rows inside a group sit in a little; on a layer inside a recipe, more. */
const indent = (depth: number) =>
  depth >= 2 ? 'ml-10' : depth === 1 ? 'ml-5' : undefined;

const mainClass =
  'flex min-w-0 flex-1 items-center gap-2 rounded-xl py-1.5 pr-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40';

function Pipeline({
  photo,
  results,
  onSelect,
}: {
  photo: Photo;
  results: PhotoResults | undefined;
  onSelect?: () => void;
}) {
  const [mark, setMark] = useState<DropMark>(null);
  const picked = usePicked((s) => (s.photoId === photo.id ? s.ids : NONE));
  // Picking ends when the selection moves on.
  const selectionKey = JSON.stringify(photo.selection);
  // biome-ignore lint/correctness/useExhaustiveDependencies: clears on each new selection
  useEffect(() => usePicked.getState().clear(), [selectionKey]);
  // Newest on top, as in Photoshop: the photo is the bottom layer.
  const layers = true;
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
  const spans = zoneSpans(photo);
  const rows = stepRows(photo, ...spans.layer);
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

  /** `depth`: 0 at the top, 1 in a group, 2 on a layer inside a recipe. */
  const renderStep = (step: Step, index: number, depth: number) => {
    const tool = getTool(step.toolId);
    const result = results?.steps[step.id];
    const Icon = tool?.icon ?? ListOrderedIcon;
    const name = tool?.name ?? 'Unavailable tool';
    const on = isStepOn(photo, step);
    const detail = !on
      ? 'hidden'
      : // From the step as it is now: a result can be from before an undo.
        (result?.error ?? (tool ? tool.summarize(valuesOf(tool, step)) : ''));
    return (
      <li
        key={step.id}
        draggable
        aria-current={isSelected(photo.selection, step.id)}
        data-picked={picked.includes(step.id) || undefined}
        onDragStart={(event) =>
          startStepDrag(event, { kind: 'step', photoId: photo.id, index })
        }
        onDragEnd={() => {
          endStepDrag();
          setMark(null);
        }}
        className={cn(rowClass, 'group/step', indent(depth))}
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
          aria-pressed={picked.includes(step.id) || undefined}
          onClick={(event) => {
            // ⇧- or ⌘-click picks several, for ⌘G, Delete and ⌘J together.
            if (event.shiftKey || event.metaKey || event.ctrlKey) {
              const { selection } = photo;
              usePicked
                .getState()
                .toggle(
                  photo.id,
                  step.id,
                  selection.kind === 'step' ? selection.stepId : undefined,
                );
              return;
            }
            choose({ kind: 'step', stepId: step.id });
          }}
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
          stepId={step.id}
          locked={!!step.locked}
        />
      </li>
    );
  };

  // Newest on top in Layers: rows turn over, and a group's steps with them.
  const inOrder = <T,>(items: T[]) => (layers ? [...items].reverse() : items);

  /**
   * Canvas operations (under every layer) and export settings (after them
   * all) are listed apart, under their own heading, one row per step.
   */
  const renderRow = (row: StepRow, depth = 0): React.JSX.Element => {
    if (row.kind === 'step') return renderStep(row.step, row.index, depth);
    const { group, start, end } = row;
    // A tool's group and a layer start open, so what is on them is in view.
    const open = expanded.has(group.id) !== !!(group.toolId || group.board);
    const Icon = group.board
      ? SquareStackIcon
      : ((group.toolId ? getTool(group.toolId)?.icon : undefined) ??
        presets.find((preset) => preset.id === group.presetId)?.icon ??
        BookmarkIcon);
    // Canvas and export steps of a recipe count too, wherever they are
    // listed; a layer inside it counts once.
    const size =
      photo.steps.filter((step) => step.groupId === group.id).length +
      Object.values(photo.groups).filter(
        (inner) =>
          inner.parentId === group.id &&
          photo.steps.some((step) => step.groupId === inner.id),
      ).length;
    // A layer is chosen through its own step, which holds its settings.
    const own = group.board
      ? photo.steps.find(
          (step) => step.groupId === group.id && step.toolId === BOARD_TOOL,
        )
      : undefined;
    const items = size - (own ? 1 : 0);
    const detail = !group.enabled
      ? 'hidden'
      : group.board
        ? items
          ? `Layer · ${items} ${items === 1 ? 'item' : 'items'}`
          : 'Empty layer'
        : `${group.toolId ? 'Tool' : 'Recipe'} · ${size} ${size === 1 ? 'layer' : 'layers'}`;
    return (
      <Fragment key={group.id}>
        <li
          draggable
          aria-current={
            isSelected(photo.selection, group.id) ||
            (!!own && isSelected(photo.selection, own.id))
          }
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
          className={cn(rowClass, 'group/step', indent(depth))}
          {...(layers
            ? dropProps(group.id, end + 1, open ? end + 1 : start)
            : dropProps(group.id, start, open ? start : end + 1))}
        >
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${open ? 'Hide' : 'Show'} the layers in ${group.name}`}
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
            onClick={() =>
              choose(
                own
                  ? { kind: 'step', stepId: own.id }
                  : { kind: 'group', groupId: group.id },
              )
            }
          >
            <Thumb src={inputAt(photo, results, end + 1).thumbUrl} />
            <span
              className={cn('min-w-0 flex-1', !group.enabled && 'opacity-55')}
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
                {detail}
              </span>
            </span>
          </button>
          <GroupActions
            photoId={photo.id}
            groupId={group.id}
            name={group.name}
            enabled={group.enabled}
            locked={!!group.locked}
          />
        </li>
        {open
          ? group.board
            ? inOrder(
                photo.steps
                  .slice(start, end + 1)
                  .flatMap((step, i) =>
                    step === own
                      ? []
                      : [renderStep(step, start + i, depth + 1)],
                  ),
              )
            : // A recipe lists its layers as layers, with what is on them.
              inOrder(
                stepRows(photo, start, end + 1, group.id).map((inner) =>
                  renderRow(inner, depth + 1),
                ),
              )
          : null}
      </Fragment>
    );
  };

  /**
   * Rows for steps `from` to `to`, newest on top. A group gets its row once,
   * where it lives (`groupSpan`); its steps in other sections are plain rows.
   */
  const renderRows = (from: number, to: number) =>
    inOrder(
      stepRows(photo, from, to).flatMap((row) => {
        if (
          row.kind === 'group' &&
          groupSpan(photo, row.group.id)?.start !== row.start
        ) {
          return photo.steps
            .slice(row.start, row.end + 1)
            .map((step, i) => renderStep(step, row.start + i, 0));
        }
        return [renderRow(row)];
      }),
    );

  const heading = (label: string) => (
    <li className="px-2 pt-2 pb-0.5">
      <h3 className="text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground uppercase">
        {label}
      </h3>
    </li>
  );
  const hasExport = spans.export[0] < spans.export[1];

  const zoneRows = (zone: 'canvas' | 'export') => {
    const [from, to] = spans[zone];
    if (from === to) return null;
    return (
      <>
        {heading(zone === 'canvas' ? 'Canvas' : 'Export')}
        {renderRows(from, to)}
      </>
    );
  };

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

  return (
    <ol
      className="@container grid grid-cols-1 gap-0.5"
      aria-label={`${photo.name} layers`}
    >
      {zoneRows('export')}
      {hasExport && rows.length ? (
        // The panel's own title names the layers; a line sets them apart.
        <li aria-hidden="true" className="mx-2 my-1 h-px bg-border" />
      ) : null}
      {renderRows(...spans.layer)}
      {zoneRows('canvas')}
      {sourceRow}
    </ol>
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

  return (
    <Panel
      title="Layers"
      className={className}
      style={style}
      actions={
        photo ? (
          <>
            <CopyStepsButton photo={photo} />
            <SavePresetButton photo={photo} />
            <AddLayerMenu photo={photo} onAdded={onLayerAdded} />
            <IconButton
              label="Add a tool"
              icon={<PlusIcon />}
              onClick={onAddTool}
            />
          </>
        ) : null
      }
      footer={photo ? <OutputRow photo={photo} results={results} /> : null}
    >
      {photo ? (
        <Pipeline photo={photo} results={results} onSelect={onSelect} />
      ) : (
        <Empty className="p-6">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ListOrderedIcon />
            </EmptyMedia>
            <EmptyTitle>No photo selected</EmptyTitle>
            <EmptyDescription>
              What you add to a photo stacks up here, newest on top.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}
      <SavePresetDialog />
    </Panel>
  );
}
