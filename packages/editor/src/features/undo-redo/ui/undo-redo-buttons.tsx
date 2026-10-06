'use client';

import { ButtonGroup } from '@photo/ui/components/button-group';
import { IconButton } from '@photo/ui-fields';
import { Redo2Icon, Undo2Icon } from 'lucide-react';
import { usePhotoStore } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';

export function UndoRedoButtons({ photoId }: { photoId: string }) {
  const undoLabel = usePhotoStore((s) => s.undoStack[photoId]?.at(-1)?.label);
  const redoLabel = usePhotoStore((s) => s.redoStack[photoId]?.at(-1)?.label);
  const { undo, redo } = usePhotoStore.getState();
  const t = useT();

  return (
    <ButtonGroup>
      <IconButton
        variant="outline"
        className="bg-background text-foreground"
        label={
          undoLabel
            ? t('Undo {label}', { label: t(undoLabel) })
            : t('Nothing to undo')
        }
        shortcut="⌘Z"
        disabled={!undoLabel}
        icon={<Undo2Icon />}
        onClick={() => undo(photoId)}
      />
      <IconButton
        variant="outline"
        className="bg-background text-foreground"
        label={
          redoLabel
            ? t('Redo {label}', { label: t(redoLabel) })
            : t('Nothing to redo')
        }
        shortcut="⇧⌘Z"
        disabled={!redoLabel}
        icon={<Redo2Icon />}
        onClick={() => redo(photoId)}
      />
    </ButtonGroup>
  );
}
