'use client';

import { FolderArchiveIcon } from 'lucide-react';
import { useState } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { IconButton } from '../../../shared/ui/icon-button';

import { downloadAllPhotos } from '../lib/download-all';

/** Saves every photo's output in one ZIP. Shown once there is more than one photo. */
export function DownloadAllButton({ className }: { className?: string }) {
  const count = usePhotoStore((s) => s.order.length);
  const [busy, setBusy] = useState(false);
  if (count < 2) return null;
  return (
    <IconButton
      label={`Download all ${count} photos (ZIP)`}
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
