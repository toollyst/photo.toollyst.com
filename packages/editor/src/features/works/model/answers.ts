import { answerKeys } from '@photo/doc';
import { renderEngine } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { roomForFiles } from '../../../entities/photo';
import {
  hasWorkAnswer,
  removeWorkAnswer,
  removeWorkFiles,
  type WorkRecord,
  writeWorkAnswer,
} from '../../../entities/work';
import { deviceTitle } from '../../../shared/host';
import { translate } from '../../../shared/i18n';

/*
 * What models drew for a work's layers, kept in its folder so the work
 * opens as it was left. After its settings, never in their way: the record
 * names them first (`WorkRecord.answers`), then their files are made to
 * agree with it, those no longer named gone and those not there written.
 * Which are there is the files' own word: one that was named but never
 * written (no room, the app closed) is written the next time there is one.
 */

/** A work as it was last saved. */
type Saved = {
  /** Its record; null once the work is gone. */
  record: () => WorkRecord | null;
  /** Its record written again without the files that went. */
  without: (gone: readonly string[]) => Promise<void>;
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

/** What such a picture takes at most, about, by the pixel: packed, it is a little over half its bytes. */
const BYTES_A_PIXEL = 2;

async function write(id: string, keys: readonly string[], saved: Saved) {
  const room = await roomForFiles();
  const record = saved.record();
  if (!record) return;
  // Packing one takes seconds: not for a disk that has no room for it.
  if (room < record.width * record.height * BYTES_A_PIXEL) return tellNoRoom();
  for (const key of keys) {
    const file = await renderEngine.pictureFile(key).catch(() => null);
    if (!file || !saved.record()) continue;
    try {
      await writeWorkAnswer(id, key, file);
    } catch {
      return tellNoRoom();
    }
    // The work went meanwhile: its folder doesn't come back for this.
    if (!saved.record()) await removeWorkFiles(id);
  }
  toldNoRoom = false;
}

/** Said once, until there is room again: the settings are safe, only the wait comes back. */
function tellNoRoom() {
  if (toldNoRoom) return;
  toldNoRoom = true;
  toast.add({
    type: 'info',
    title: translate('No room to keep the noise reduction'),
    description: translate(
      '{device} is out of space. Your settings are saved, but the noise reduction will run again when you open this photo.',
      { device: translate(deviceTitle()) },
    ),
  });
}
