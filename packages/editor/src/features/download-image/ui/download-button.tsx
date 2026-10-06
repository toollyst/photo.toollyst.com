'use client';

import { toast } from '@photo/ui/components/toast';
import { IconButton } from '@photo/ui-fields';
import { DownloadIcon } from 'lucide-react';
import { useT } from '../../../shared/i18n';
import { extensionFor } from '../../../shared/lib/format';
import type { ImageAsset } from '../../../shared/lib/image';
import { saver } from '../../../shared/platform';

/** `baseName` has no extension; the right one is added for the image type. */
export function downloadImage(asset: ImageAsset, baseName: string) {
  saver().save(asset.blob, `${baseName}.${extensionFor(asset.type)}`);
}

export function downloadBlob(blob: Blob, baseName: string) {
  saver().save(blob, `${baseName}.${extensionFor(blob.type)}`);
}

type DownloadButtonProps = {
  /** A file that already exists, such as the source or the output. */
  asset?: ImageAsset;
  /** Makes the file on demand, e.g. by encoding a step's pixels. */
  getFile?: () => Promise<Blob>;
  /** File name without extension, e.g. "sunset-output". */
  fileName: string;
  label: string;
  className?: string;
};

export function DownloadButton({
  asset,
  getFile,
  fileName,
  label,
  className,
}: DownloadButtonProps) {
  const t = useT();
  const download = async () => {
    if (asset) return downloadImage(asset, fileName);
    if (!getFile) return;
    try {
      downloadBlob(await getFile(), fileName);
    } catch {
      toast.add({
        type: 'error',
        title: t('Couldn’t download'),
        description: t('This layer isn’t ready yet. Try again in a moment.'),
      });
    }
  };
  return (
    <IconButton
      variant="outline"
      className={className}
      label={label}
      icon={<DownloadIcon />}
      onClick={() => void download()}
    />
  );
}
