'use client';

import { Button } from '@photo/ui/components/button';
import { DownloadIcon } from 'lucide-react';
import { useState } from 'react';

import { useT } from '../../../shared/i18n';
import { useIsPhone } from '../../../shared/lib/hooks/use-phone';
import { saveFolders } from '../../../shared/platform';
import { useNamesThere } from '../lib/use-names-there';
import type { Existing } from '../model/export';
import { keepHow, keptHow } from '../model/kept';
import { placeFor } from '../model/place';
import { saveSlices } from '../model/slices';
import { Where } from './where';

/** Where the files of these slices go, and the press that makes them. */
export function SlicesExport({
  photoId,
  which,
  names,
}: {
  photoId: string;
  /** Their ids; all when left out. */
  which?: readonly string[];
  /** The files there will be. */
  names: readonly string[];
}) {
  const t = useT();
  const phone = useIsPhone();
  const [before] = useState(keptHow);
  const [folder, setFolder] = useState(saveFolders() ? before.folder : null);
  // The same ones are made again and again: their places are theirs.
  const [existing, setExisting] = useState<Existing>('replace');
  const there = useNamesThere(folder, names);
  const save = async () => {
    const to = await placeFor(folder, existing, phone);
    if (!to) return;
    if (to.kind === 'folder') {
      setFolder(to.folder);
      keepHow({ ...keptHow(), folder: to.folder });
    }
    void saveSlices(photoId, which, to);
  };
  return (
    <div className="grid grid-cols-1 gap-3" data-slices-export={names.length}>
      <Where
        folder={folder}
        onFolder={setFolder}
        existing={existing}
        onExisting={setExisting}
        there={there}
        isShared={phone}
      />
      <Button
        type="button"
        disabled={!names.length}
        onClick={() => void save()}
        className="w-full pointer-coarse:h-11"
      >
        <DownloadIcon className="size-4" />
        {names.length === 1
          ? t('Export 1 file')
          : t('Export {count} files', { count: names.length })}
      </Button>
    </div>
  );
}
