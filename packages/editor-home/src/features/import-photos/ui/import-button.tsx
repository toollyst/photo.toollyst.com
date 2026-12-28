'use client';

import { importFromFiles, importFromFolder, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { FolderIcon, ImagesIcon, ImportIcon } from 'lucide-react';

/** Brings photos in: a folder of them, or some picked. */
export function ImportButton() {
  const t = useT();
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
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
