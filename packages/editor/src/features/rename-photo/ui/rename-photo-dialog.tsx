'use client';

import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Input } from '@photo/ui/components/input';
import { useId, useState } from 'react';
import { usePhotoStore } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';

import { useRenamePhotoStore } from '../model/store';

/** Names a photo: its tab, its row and the files it saves. */
export function RenamePhotoDialog() {
  const photoId = useRenamePhotoStore((s) => s.photoId);
  const setPhotoId = useRenamePhotoStore((s) => s.setPhotoId);
  const photo = usePhotoStore((s) => (photoId ? s.photos[photoId] : undefined));
  const [name, setName] = useState('');
  const [shownFor, setShownFor] = useState<string | null>(null);
  const nameId = useId();
  const t = useT();
  // A new photo to rename starts from its name.
  if (photo && shownFor !== photo.id) {
    setShownFor(photo.id);
    setName(photo.name);
  }
  const close = () => setPhotoId(null);
  const save = () => {
    if (photo && name.trim()) {
      usePhotoStore.getState().renamePhoto(photo.id, name);
    }
    close();
  };

  return (
    <Dialog open={!!photo} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-md">
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <DialogHeader>
            <DialogTitle>{t('Rename photo')}</DialogTitle>
          </DialogHeader>
          <div className="grid gap-1.5">
            <label htmlFor={nameId} className="text-xs font-medium">
              {t('Name')}
            </label>
            <Input
              id={nameId}
              value={name}
              maxLength={120}
              autoFocus
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>
              {t('Cancel')}
            </Button>
            <Button type="submit" disabled={!name.trim()}>
              {t('Rename')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
