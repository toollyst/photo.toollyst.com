import {
  type ExportSettings,
  exportExtension,
  exportFileName,
} from '@photo/doc';

import { usePhotoStore, versionNamed } from '../../../entities/photo';
import { useWorksStore } from '../../../entities/work';
import { today, unique } from '../../../features/download-image';
import { stripExtension } from '../../../shared/lib/format';

const EXTENSIONS: Record<ExportSettings['format'], string> = {
  keep: 'jpg',
  jpeg: 'jpg',
  png: 'png',
  webp: 'webp',
  avif: 'avif',
  tiff: 'tif',
  pdf: 'pdf',
};

/**
 * What the files will be called, before one is made: to say which are in
 * the folder already. Names that go by a file's own size, and those of
 * artboards, are only known with the files.
 */
export function plannedNames(
  ids: readonly string[],
  settings: ExportSettings,
): string[] {
  const { naming, screens, split, format } = settings;
  const { photos } = usePhotoStore.getState();
  const { works } = useWorksStore.getState();
  const used = new Set<string>();
  const extension = exportExtension(EXTENSIONS[format], naming);
  const ends = screens?.length
    ? screens.map(({ suffix }) => suffix)
    : split
      ? Array.from(
          { length: split.columns * split.rows },
          (_, i) => `-${i + 1}`,
        )
      : [''];
  // One PDF is called by the first of them.
  const named = format === 'pdf' ? ids.slice(0, 1) : ids;
  return named.flatMap((id, index) => {
    const version = versionNamed(id);
    const own = version?.photo.id ?? id;
    const work = works?.find((each) => each.id === own);
    const photo = photos[own];
    const name = version?.name ?? photo?.name ?? work?.name;
    if (name === undefined) return [];
    const base = exportFileName(
      naming,
      {
        name: stripExtension(name),
        info: photo?.info ?? work?.info,
        file: work?.file ?? null,
        width: 0,
        height: 0,
        today: today(),
      },
      index,
    );
    return ends.map((end) => unique(used, base, extension, end));
  });
}
