'use client';

import { fieldSpec } from '@photo/engine';
import { getTool } from '@photo/tools';
import { CopyIcon } from 'lucide-react';

import { type Photo, usePhotoStore } from '@/src/entities/photo';
import { cn } from '@/src/shared/lib/utils';
import { toast } from '@/src/shared/ui/shadcn/toast';

/** Tools that combine photos (collages) stay with the photo they belong to. */
function combines(toolId: string): boolean {
  const tool = getTool(toolId);
  return (
    !!tool &&
    Object.keys(tool.fields).some(
      (key) => fieldSpec(tool, key).type === 'photos',
    )
  );
}

export function copyStepsToAll(photo: Photo) {
  const { order, copySteps, undo } = usePhotoStore.getState();
  const copied = copySteps(photo.id, order);
  if (!copied.length) return;
  const kept = photo.steps.some((step) => combines(step.toolId));
  toast.add({
    type: 'success',
    title:
      copied.length === 1
        ? 'Layers copied to 1 photo'
        : `Layers copied to ${copied.length} photos`,
    description: kept
      ? 'Layers that combine photos stay with this one.'
      : 'Each photo can still be changed on its own.',
    actionProps: {
      children: 'Undo',
      onClick: () => {
        for (const photoId of copied) undo(photoId);
      },
    },
  });
}

/**
 * Gives every other open photo these steps, for batch work. Shown once there
 * is another photo; takes its room even when there are no steps, so nothing moves.
 */
export function CopyStepsButton({
  photo,
  className,
}: {
  photo: Photo;
  className?: string;
}) {
  const others = usePhotoStore((s) => s.order.length - 1);
  if (others < 1) return null;
  return (
    <button
      type="button"
      disabled={!photo.steps.length}
      onClick={() => copyStepsToAll(photo)}
      className={cn(
        'flex h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-dashed text-xs font-medium whitespace-nowrap text-muted-foreground transition-colors outline-none hover:border-brand/50 hover:bg-brand/5 hover:text-brand focus-visible:ring-2 focus-visible:ring-ring/40 disabled:invisible',
        className,
      )}
    >
      <CopyIcon className="size-3.5" />
      Use these layers on all photos
    </button>
  );
}
