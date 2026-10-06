'use client';

import { IconButton } from '@photo/ui-fields';
import { FolderArchiveIcon } from 'lucide-react';
import { useState } from 'react';
import { usePhotoStore } from '../../../entities/photo';
import { useT } from '../../../shared/i18n';

import { downloadAllPhotos } from '../lib/download-all';

/** Saves every photo's output in one ZIP. Shown once there is more than one photo. */
export function DownloadAllButton({ className }: { className?: string }) {
  const t = useT();
  const count = usePhotoStore((s) => s.order.length);
  const [busy, setBusy] = useState(false);
  if (count < 2) return null;
  return (
    <IconButton
      label={t('Download all {count} photos (ZIP)', { count })}
      icon={<FolderArchiveIcon />}
      className={className}
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        try {
          await downloadAllPhotos();
        } finally {
          setBusy(false);
        }
      }}
    />
  );
}
