'use client';

import { PhoneSheet, useIsPhone, usePhotoStore, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { useEffect } from 'react';

import { closeImageSize, useImageSize } from '../../../shared/model/image-size';
import { ImageSizeForm } from './image-size-form';

/**
 * Image size (S-34): the size the photo comes out at in pixels or a
 * percentage, how it is enlarged, and how it prints on a paper. Applied, it
 * closes; opened again, it is as it was set. A dialog, and on a phone a
 * sheet from the bottom.
 */
export function ImageSizeDialog({ photoId }: { photoId: string }) {
  const t = useT();
  const phone = useIsPhone();
  const open = useImageSize((s) => s.photoId === photoId);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  // Left with the photo: it doesn't open by itself when that is back.
  useEffect(() => closeImageSize, []);
  if (!photo) return null;

  const onOpenChange = (next: boolean) => {
    if (!next) closeImageSize();
  };
  const form = <ImageSizeForm photo={photo} onDone={closeImageSize} />;

  if (phone) {
    return (
      <PhoneSheet
        title={t('Image size')}
        open={open}
        onOpenChange={onOpenChange}
        close={t('Cancel')}
      >
        {form}
      </PhoneSheet>
    );
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="max-h-[calc(100svh-2rem)] grid-cols-1 gap-5 overflow-y-auto rounded-(--radius-dialog) bg-popover/95 p-6 font-studio scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent sm:max-w-[560px]"
      >
        <DialogHeader className="flex-row items-baseline gap-3">
          <DialogTitle className="flex-1 text-(length:--text-headline) font-normal tracking-[-0.01em] whitespace-nowrap">
            {t('Image size')}
          </DialogTitle>
          <DialogClose
            render={
              <Button
                variant="link"
                className="h-auto p-0 text-muted-foreground hover:text-foreground pointer-coarse:h-11"
              />
            }
          >
            {t('Cancel')}
          </DialogClose>
        </DialogHeader>
        <DialogDescription className="sr-only">
          {t('The size of the photo in pixels, and how it prints.')}
        </DialogDescription>
        {form}
      </DialogContent>
    </Dialog>
  );
}
