'use client';

import { Button } from '@photo/ui/components/button';
import { toast } from '@photo/ui/components/toast';
import { DownloadIcon, FolderArchiveIcon, Share2Icon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Image } from '../../../shared/host';
import { useT } from '../../../shared/i18n';
import { formatBytes, formatDimensions } from '../../../shared/lib/format';
import type { ImageAsset } from '../../../shared/lib/image';

import {
  canShareTiles,
  downloadTilesZip,
  shareTiles,
  tileFileName,
} from '../lib/tiles';
import { downloadImage } from './download-button';

type TileDownloadsProps = {
  tiles: ImageAsset[];
  /** File name without extension, e.g. "sunset-output". */
  baseName: string;
};

/** The separate files of a split output: each one, all as a ZIP, or shared. */
export function TileDownloads({ tiles, baseName }: TileDownloadsProps) {
  const t = useT();
  const [shareable, setShareable] = useState(false);
  // Share support is only known in the browser, after mount.
  useEffect(() => {
    setShareable(canShareTiles(tiles, baseName));
  }, [tiles, baseName]);

  const zip = async () => {
    try {
      await downloadTilesZip(tiles, baseName);
    } catch {
      toast.add({
        type: 'error',
        title: t('Couldn’t make the ZIP'),
        description: t('Download the images one by one instead.'),
      });
    }
  };

  return (
    <section
      aria-label={t('Split images')}
      className="grid grid-cols-1 gap-3 px-4 py-4"
    >
      <h3 className="text-xs font-semibold tracking-[0.08em] text-muted-foreground uppercase">
        {t('{count} images, in order', { count: tiles.length })}
      </h3>
      <ol className="grid grid-cols-3 gap-2">
        {tiles.map((tile, index) => (
          <li key={tile.url}>
            <button
              type="button"
              title={t('Download {name}', {
                name: tileFileName(baseName, index, tile),
              })}
              onClick={() =>
                downloadImage(
                  tile,
                  tileFileName(baseName, index, tile).replace(/\.\w+$/, ''),
                )
              }
              className="group/tile relative block aspect-square w-full overflow-hidden rounded-xl border bg-checkerboard outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            >
              <Image
                src={tile.thumbUrl}
                alt={t('Image {number}', { number: index + 1 })}
                fill
                unoptimized
                className="object-contain"
              />
              <span className="absolute top-1 left-1 rounded-md bg-black/60 px-1.5 font-mono text-[10.5px] text-white">
                {index + 1}
              </span>
              <span className="absolute inset-0 grid place-items-center bg-black/40 text-white opacity-0 transition-opacity group-hover/tile:opacity-100 group-focus-visible/tile:opacity-100">
                <DownloadIcon className="size-4" />
              </span>
            </button>
            <p className="mt-1 flex flex-wrap gap-x-1.5 font-mono text-[10.5px] text-muted-foreground">
              <span className="whitespace-nowrap">
                {formatDimensions(tile.width, tile.height)}
              </span>
              <span className="whitespace-nowrap">
                {formatBytes(tile.size)}
              </span>
            </p>
          </li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" onClick={() => void zip()}>
          <FolderArchiveIcon data-icon="inline-start" />
          {t('Download all (ZIP)')}
        </Button>
        {shareable ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void shareTiles(tiles, baseName)}
          >
            <Share2Icon data-icon="inline-start" />
            {t('Share')}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
