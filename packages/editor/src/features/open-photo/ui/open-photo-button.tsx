'use client';

import { IconButton } from '@photo/ui-fields';
import { ImagePlusIcon } from 'lucide-react';
import { useT } from '../../../shared/i18n';
import { openPhotosFromPicker } from '../model/open-photos';

export function OpenPhotoButton({
  className,
  onOpened,
}: {
  className?: string;
  onOpened?: (photoIds: string[]) => void;
}) {
  const t = useT();
  return (
    <IconButton
      label={t('Open photo')}
      icon={<ImagePlusIcon />}
      className={className}
      onClick={async () => {
        const ids = await openPhotosFromPicker();
        if (ids.length) onOpened?.(ids);
      }}
    />
  );
}
