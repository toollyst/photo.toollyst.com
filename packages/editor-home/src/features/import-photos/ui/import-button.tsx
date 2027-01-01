'use client';

import {
  askMissing,
  askPhotosFile,
  importFromFiles,
  importFromFolder,
  pickPhotosFile,
  useT,
  useWorksStore,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  FolderIcon,
  FolderInputIcon,
  FolderSearchIcon,
  ImagesIcon,
  ImportIcon,
  PackageIcon,
  PackageOpenIcon,
} from 'lucide-react';

/** Brings photos in: a folder of them, or some picked; or by themselves, from a folder that is watched. */
export function ImportButton({
  onWatch,
}: {
  /** Null where the device can't look in a folder again. */
  onWatch: (() => void) | null;
}) {
  const t = useT();
  const hasPhotos = useWorksStore((s) => !!s.works?.length);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="secondary"
            size="sm"
            aria-label={t('Import')}
            className="gap-1.5 text-(length:--text-ui) pointer-coarse:h-11 pointer-coarse:min-w-11 max-sm:px-2.5"
          />
        }
      >
        <ImportIcon aria-hidden />
        <span className="max-sm:hidden">{t('Import')}</span>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => void importFromFolder()}>
          <FolderIcon aria-hidden />
          <span className="whitespace-nowrap">{t('A folder')}</span>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => void importFromFiles()}>
          <ImagesIcon aria-hidden />
          <span className="whitespace-nowrap">{t('Photos')}</span>
        </DropdownMenuItem>
        {onWatch ? (
          <DropdownMenuItem onClick={onWatch}>
            <FolderInputIcon aria-hidden />
            <span className="whitespace-nowrap">{t('Watch a folder…')}</span>
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={() => void pickPhotosFile()}>
          <PackageOpenIcon aria-hidden />
          <span className="whitespace-nowrap">{t('A library’s file…')}</span>
        </DropdownMenuItem>
        {hasPhotos ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void askMissing()}>
              <FolderSearchIcon aria-hidden />
              <span className="whitespace-nowrap">
                {t('Find missing photos…')}
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => askPhotosFile(null)}>
              <PackageIcon aria-hidden />
              <span className="whitespace-nowrap">
                {t('Export the library…')}
              </span>
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
