'use client';

import { DownloadIcon } from 'lucide-react';

import { extensionFor } from '@/src/shared/lib/format';
import type { ImageAsset } from '@/src/shared/lib/image';
import { IconButton } from '@/src/shared/ui/icon-button';

/** `baseName` has no extension; the right one is added for the image type. */
export function downloadImage(asset: ImageAsset, baseName: string) {
  const link = document.createElement('a');
  link.href = asset.url;
  link.download = `${baseName}.${extensionFor(asset.type)}`;
  link.click();
}

type DownloadButtonProps = {
  asset: ImageAsset;
  /** File name without extension, e.g. "sunset-output". */
  fileName: string;
  label: string;
  className?: string;
};

export function DownloadButton({
  asset,
  fileName,
  label,
  className,
}: DownloadButtonProps) {
  return (
    <IconButton
      variant="outline"
      className={className}
      label={label}
      icon={<DownloadIcon />}
      onClick={() => downloadImage(asset, fileName)}
    />
  );
}
