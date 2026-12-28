import { answerKeys } from '@photo/doc';
import { renderEngine } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { roomForFiles, SMALL_FILE } from '../../../entities/photo';
import {
  hasWorkAnswer,
  loadWorks,
  removeWorkAnswer,
  removeWorkFiles,
  type WorkRecord,
  workAnswerSize,
  writeWorkAnswer,
} from '../../../entities/work';
import { deviceTitle } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import { eachOf } from '../../../shared/lib/each-of';
import { shortenMiddle } from '../../../shared/lib/format';

/*
 * What models answered for a work's layers, kept in its folder so the work
 * opens as it was left. After its settings, never in their way: the record
 * names them first (`WorkRecord.answers`), then their files are made to
 * agree with it, those no longer named gone and those not there written.
 * Which are there is the files' own word: one that was named but never
 * written (no room, the app closed) is written the next time there is one.
 * Each has the room it takes itself: a mask is kept, small as the settings
 * are, where a photo's pixels are not.
 */

/** A work as it was last saved. */
type Saved = {
  /** Its record; null once the work is gone. */
  record: () => WorkRecord | null;
  /** Its record written again without the files that went. */
  without: (gone: readonly string[]) => Promise<void>;
  /** The layers answers are for, by name, in English when it is a tool's. */
  layers: (keys: readonly string[]) => string[];
};

const keeping = new Map<string, Promise<void>>();
let toldNoRoom = false;

/** Whether files of a work's (of any's, when none is said) are being written. */
export const answersPending = (id?: string) =>
  id === undefined ? keeping.size > 0 : keeping.has(id);

/** Makes the files agree with the record just written, one save's after another's. */
export function keepAnswers(id: string, saved: Saved) {
  const next = (keeping.get(id) ?? Promise.resolve())
    .then(() => agree(id, saved))
    .catch(() => {
      // The device couldn't: the next save tries again.
    })
    .finally(() => {
      if (keeping.get(id) === next) keeping.delete(id);
    });
  keeping.set(id, next);
}

async function agree(id: string, saved: Saved) {
  const answers = saved.record()?.answers;
  if (!answers) return;
  const keys = answerKeys(answers);
  const unused = answers.files.filter((key) => !keys.includes(key));
  for (const key of unused) await removeWorkAnswer(id, key);
  const missing: string[] = [];
  for (const key of keys) {
    if (!(await hasWorkAnswer(id, key))) missing.push(key);
  }
  if (missing.length) await write(id, missing, saved);
  if (unused.length) await saved.without(unused);
}

async function write(id: string, keys: readonly string[], saved: Saved) {
  let room = await roomForFiles();
  const left: string[] = [];
  for (const key of keys) {
    const most = Math.max(room, SMALL_FILE);
    const file = await renderEngine.pictureFile(key, most).catch(() => null);
    if (!saved.record()) return;
    if (!file) continue;
    if (file === 'too large' || file.size > most) {
      left.push(key);
      continue;
    }
    try {
      await writeWorkAnswer(id, key, file);
      room -= file.size;
    } catch {
      // The disk took no more of it, unless the file itself went meanwhile:
      // a work's own, let go of since (the next save has it packed anew).
      if (await isThere(file)) left.push(key);
    }
    // The work went meanwhile: its folder doesn't come back for this.
    if (!saved.record()) return removeWorkFiles(id);
  }
  if (!left.length) toldNoRoom = false;
  // None of the photo's as it was saved here: a later save says whose they are.
  const layers = saved.layers(left);
  if (layers.length) tellNoRoom(layers);
}

const isThere = (file: Blob) =>
  file
    .slice(0, 1)
    .arrayBuffer()
    .then(
      () => true,
      () => false,
    );

/** Said once, until there is room again: the settings are safe, only the wait comes back. */
function tellNoRoom(layers: readonly string[]) {
  if (toldNoRoom) return;
  toldNoRoom = true;
  toast.add({
    type: 'info',
    title: translate('No room to keep part of your work'),
    description: translate(
      '{device} is out of space. Your settings are saved, but these layers will run again when you open this photo: {layers}.',
      {
        device: translate(deviceTitle()),
        layers: layers.map((name) => shortenMiddle(translate(name))).join(', '),
      },
    ),
  });
}

/** Bytes what models answered takes on the device, for every work kept there: the files say. */
export async function answersKeptSize(): Promise<number> {
  const works = await loadWorks().catch(() => []);
  let bytes = 0;
  await eachOf(works, 64, async ({ id, keeps }) => {
    for (const path of keeps) {
      if (!path.startsWith('answers/')) continue;
      bytes += await workAnswerSize(id, path.slice(8)).catch(() => 0);
    }
  });
  return bytes;
}
