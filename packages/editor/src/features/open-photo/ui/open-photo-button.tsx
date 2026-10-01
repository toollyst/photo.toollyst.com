'use client';

import { IconButton } from '@photo/ui-fields';
import { ImagePlusIcon } from 'lucide-react';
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
