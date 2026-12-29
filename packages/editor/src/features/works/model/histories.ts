import { usePhotoStore } from '../../../entities/photo';
import {
  loadWorks,
  removeWorkAnswer,
  workFileSize,
} from '../../../entities/work';
import { eachOf } from '../../../shared/lib/each-of';
import { dropHistory } from './history';
import { forgetUnusedRefs } from './refs';
import { rewriteClosedRecord } from './sync';

/** What the histories of the kept works take on the device. */

const AT_ONCE = 16;

/** The bytes only the works' histories take, for every work kept here. */
export async function historiesSize(): Promise<number> {
  const works = await loadWorks().catch(() => []);
  let bytes = 0;
  await eachOf(works, 64, async ({ id, past }) => {
    for (const path of past) {
      const size = await workFileSize(id, path).catch(() => 0);
      bytes += size;
    }
  });
  return bytes;
}

/** Lets go of every work's history: their photos stay as they are. An open one's work is written so with its next save. */
export async function clearHistories() {
  const works = await loadWorks();
  await eachOf(works, AT_ONCE, async ({ id, past }) => {
    if (usePhotoStore.getState().photos[id]) {
      dropHistory(id);
      return;
    }
    if (!past.length) return;
    let answers: readonly string[] = [];
    await rewriteClosedRecord(id, async (record) => {
      const { history } = record;
      if (!history) return null;
      const gone = new Set(history.past.assets);
      answers = history.past.answers;
      return {
        record: {
          ...record,
          assets: record.assets.filter((asset) => !gone.has(asset)),
          linked: Object.fromEntries(
            Object.entries(record.linked).filter(([asset]) => !gone.has(asset)),
          ),
          history: { files: [], past: { assets: [], answers: [] }, cut: true },
        },
      };
    });
    for (const key of answers) await removeWorkAnswer(id, key);
  });
  await forgetUnusedRefs(works.flatMap(({ refs }) => refs));
}
