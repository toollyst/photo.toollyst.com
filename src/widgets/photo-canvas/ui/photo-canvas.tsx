'use client';

import {
  DiamondIcon,
  EyeOffIcon,
  ImageIcon,
  LoaderCircleIcon,
  SplitSquareHorizontalIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useState } from 'react';

import { nodeOf, type Photo, usePhotoStore } from '@/src/entities/photo';
import { getTool } from '@/src/entities/tool';
import { ImageStage } from '@/src/features/compare-view';
import { DownloadButton } from '@/src/features/download-image';
import { UndoRedoButtons } from '@/src/features/undo-redo';
import {
  formatBytes,
  formatDimensions,
  formatImageType,
  stripExtension,
} from '@/src/shared/lib/format';
import { cn } from '@/src/shared/lib/utils';
import { AdSlot, isAdSlotVisible } from '@/src/shared/ui/ad-slot';
import { IconButton } from '@/src/shared/ui/icon-button';
import { ButtonGroup } from '@/src/shared/ui/shadcn/button-group';

function Chip({
  tone,
  children,
}: {
  tone: 'busy' | 'warn' | 'error';
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        'absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-xs font-medium shadow-sm [&_svg]:size-3.5',
        tone === 'busy' && 'text-brand',
        tone === 'warn' && 'text-warning',
        tone === 'error' && 'text-destructive',
      )}
    >
      {children}
    </span>
  );
}

function CanvasView({ photo }: { photo: Photo }) {
  const results = usePhotoStore((s) => s.results[photo.id]);
  const computing = usePhotoStore((s) => s.computing[photo.id] ?? false);
  const [comparing, setComparing] = useState(false);
  const node = nodeOf(photo, results);

  const tool = node.kind === 'step' ? getTool(node.step.toolId) : undefined;
  const title =
    node.kind === 'source'
      ? 'Source'
      : node.kind === 'output'
        ? 'Output'
        : `Step ${node.index + 1} · ${tool?.name ?? 'Step'}`;
  const Icon =
    node.kind === 'source'
      ? ImageIcon
      : node.kind === 'output'
        ? DiamondIcon
        : (tool?.icon ?? ImageIcon);
  const before =
    node.kind === 'step'
      ? node.index === 0
        ? 'Source'
        : `Step ${node.index}`
      : 'Source';
  const compareWith = node.input;
  const baseName = stripExtension(photo.name);
  const part = node.kind === 'step' ? `step-${node.index + 1}` : node.kind;
  const detail =
    node.kind === 'step'
      ? node.step.enabled
        ? (node.result?.summary ?? tool?.summarize(node.step.params))
        : 'bypassed · passes its input through'
      : node.kind === 'output'
        ? `${photo.steps.filter((s) => s.enabled).length} of ${photo.steps.length} steps on`
        : photo.name;

  return (
    <>
      <div className="flex h-11 shrink-0 items-center gap-3 border-b px-3">
        <UndoRedoButtons photoId={photo.id} />
        <h2 className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold">
          <Icon className="size-4 shrink-0 text-brand" />
          <span className="truncate">{title}</span>
        </h2>
        <ButtonGroup>
          <IconButton
            variant="outline"
            className={cn(
              'bg-background',
              comparing && compareWith && 'bg-brand/10 text-brand',
            )}
            label={
              !compareWith
                ? 'Nothing comes before the source'
                : comparing
                  ? 'Stop comparing'
                  : `Compare with ${before}`
            }
            aria-pressed={comparing && !!compareWith}
            disabled={!compareWith}
            icon={<SplitSquareHorizontalIcon />}
            onClick={() => setComparing((value) => !value)}
          />
          <DownloadButton
            className="bg-background"
            asset={node.asset}
            fileName={`${baseName}-${part}`}
            label={`Download ${node.kind === 'step' ? `step ${node.index + 1}` : node.kind}`}
          />
        </ButtonGroup>
      </div>

      <ImageStage
        asset={node.asset}
        compareWith={compareWith}
        comparing={comparing}
        labels={{ before, after: title }}
        alt={`${photo.name}, ${title}`}
      >
        {computing ? (
          <Chip tone="busy">
            <LoaderCircleIcon className="animate-spin" />
            Recalculating
          </Chip>
        ) : node.kind === 'step' && node.result?.error ? (
          <Chip tone="error">
            <TriangleAlertIcon />
            {node.result.error}
          </Chip>
        ) : node.kind === 'step' && !node.step.enabled ? (
          <Chip tone="warn">
            <EyeOffIcon />
            Bypassed · showing its input
          </Chip>
        ) : null}
      </ImageStage>

      <div className="flex shrink-0 flex-wrap gap-x-4 gap-y-1 border-t bg-sidebar px-3 py-2 font-mono text-[11.5px] text-muted-foreground">
        <span className="font-medium text-foreground">{title}</span>
        {detail ? (
          <span className="min-w-0 max-w-full truncate">{detail}</span>
        ) : null}
        <span>{formatDimensions(node.asset.width, node.asset.height)}</span>
        <span>{formatImageType(node.asset.type)}</span>
        <span>{formatBytes(node.asset.size)}</span>
      </div>
    </>
  );
}

/** The editor for the active photo: toolbar, canvas, details and the canvas ad slot. */
export function PhotoCanvas({ photoId }: { photoId: string }) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  if (!photo) return null;
  const selectionKey =
    photo.selection.kind === 'step'
      ? photo.selection.stepId
      : photo.selection.kind;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Keyed so comparing resets when the selection changes. */}
      <CanvasView key={`${photo.id}:${selectionKey}`} photo={photo} />
      {isAdSlotVisible() ? (
        <div className="shrink-0 border-t bg-sidebar px-3 py-2">
          <AdSlot zone="canvas" />
        </div>
      ) : null}
    </div>
  );
}
