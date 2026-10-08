import {
  readWorkRecordOf,
  workFromHistory,
  writeWork,
} from '../../../entities/work';
import { files } from '../../../shared/platform';

/** Where the photo history kept its copies (features/photo-history). */
const HISTORY = 'history';

/**
 * Turns the old photo history into works, once: each saved photo's settings,
 * assets and thumbnail become a work, then the whole history goes, with the
 * copies of the photos and their outputs it kept. Returns how many works
 * it made. Run it when the studio replaces the old workspace, before the
 * history is read by anything else.
 */
export async function migratePhotoHistory(): Promise<number> {
  let ids: string[];
  try {
    ids = await files().folders(`${HISTORY}/photos`);
  } catch {
    return 0;
  }
  let made = 0;
  for (const id of ids) {
    const dir = `${HISTORY}/photos/${id}`;
    try {
      const meta = await files().read(`${dir}/meta.json`);
      const work = meta ? workFromHistory(JSON.parse(await meta.text())) : null;
      if (!work || (await readWorkRecordOf(work.record.id))) continue;
      const assets = new Map<string, Blob>();
      for (const asset of work.record.assets) {
        const file = await files().read(`${dir}/assets/${asset}`);
        if (file) assets.set(asset, new Blob([file], { type: 'image/png' }));
      }
      const thumb = await files().read(`${dir}/${work.thumbFile}`);
      await writeWork({
        record: {
          ...work.record,
          assets: work.record.assets.filter((asset) => assets.has(asset)),
          thumb: thumb ? work.record.thumb : null,
        },
        document: work.document,
        thumb: thumb ?? undefined,
        assets,
        kept: [],
      });
      made++;
    } catch {
      // Unreadable: it goes with the rest.
    }
  }
  await files().remove(HISTORY);
  return made;
}
