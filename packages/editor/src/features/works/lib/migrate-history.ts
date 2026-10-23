import {
  readWorkRecordOf,
  workFromHistory,
  worksKept,
  writeWork,
} from '../../../entities/work';
import { files } from '../../../shared/platform';

/** Where the photo history kept its copies (features/photo-history). */
const HISTORY = 'history';

/**
 * Turns the old photo history into works, once: each saved photo's settings,
 * assets and thumbnail become a work, and only then does that photo's copy
 * go (for a pasted photo it is the only one). A photo that can't become a
 * work stays where it was; the history goes as a whole once none is left.
 * Nothing happens while works are not kept. Returns how many works it
 * made. Run it when the studio replaces the old workspace, before the
 * history is read by anything else.
 */
export async function migratePhotoHistory(): Promise<number> {
  if (!worksKept()) return 0;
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
      if (!work) continue;
      if (await readWorkRecordOf(work.record.id)) {
        // Made into a work before: the copy is no longer needed.
        await files().remove(dir);
        continue;
      }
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
      await files().remove(dir);
    } catch {
      // Unreadable, or the work couldn't be written: kept, to try again.
    }
  }
  const left = await files()
    .folders(`${HISTORY}/photos`)
    .catch(() => null);
  if (left?.length === 0) await files().remove(HISTORY);
  return made;
}
