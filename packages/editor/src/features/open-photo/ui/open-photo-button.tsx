'use client';

import { ImagePlusIcon } from 'lucide-react';

import { IconButton } from '../../../shared/ui/icon-button';

import { openPhotosFromPicker } from '../model/open-photos';

export function OpenPhotoButton({
  className,
  onOpened,
}: {
  className?: string;
  onOpened?: (photoIds: string[]) => void;
}) {
  return (
    <IconButton
      label="Open photo"
      icon={<ImagePlusIcon />}
      className={className}
      onClick={async () => {
        const ids = await openPhotosFromPicker();
        if (ids.length) onOpened?.(ids);
      }}
    />
  );
}
