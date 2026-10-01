'use client';

import { Redo2Icon, Undo2Icon } from 'lucide-react';

import { usePhotoStore } from '@/src/entities/photo';
import { IconButton } from '@/src/shared/ui/icon-button';
import { ButtonGroup } from '@/src/shared/ui/shadcn/button-group';

export function UndoRedoButtons({ photoId }: { photoId: string }) {
  const undoLabel = usePhotoStore((s) => s.undoStack[photoId]?.at(-1)?.label);
  const redoLabel = usePhotoStore((s) => s.redoStack[photoId]?.at(-1)?.label);
  const { undo, redo } = usePhotoStore.getState();

  return (
    <ButtonGroup>
      <IconButton
        variant="outline"
        className="bg-background text-foreground"
        label={undoLabel ? `Undo ${undoLabel}` : 'Nothing to undo'}
        shortcut="⌘Z"
        disabled={!undoLabel}
        icon={<Undo2Icon />}
        onClick={() => undo(photoId)}
      />
      <IconButton
        variant="outline"
        className="bg-background text-foreground"
        label={redoLabel ? `Redo ${redoLabel}` : 'Nothing to redo'}
        shortcut="⇧⌘Z"
        disabled={!redoLabel}
        icon={<Redo2Icon />}
        onClick={() => redo(photoId)}
      />
    </ButtonGroup>
  );
}
