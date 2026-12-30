import { type MeasureKey, recordsCsv } from '@photo/doc';

import { usePhotoStore } from '../../../entities/photo';
import { stripExtension } from '../../../shared/lib/format';
import { saver } from '../../../shared/platform';

/** Saves what was measured of a photo as a CSV file, `say` the words of its columns; whether there was any. */
export async function downloadRecords(
  photoId: string,
  say: (key: MeasureKey | 'name' | 'unit') => string,
): Promise<boolean> {
  const photo = usePhotoStore.getState().photos[photoId];
  const records = photo?.layout?.records;
  if (!photo || !records?.length) return false;
  const blob = new Blob([recordsCsv(records, say)], {
    type: 'text/csv;charset=utf-8',
  });
  return saver().save(blob, `${stripExtension(photo.name)}-measurements.csv`);
}
