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

/**
 * Those only a work's history uses that this window wrote or found there,
 * by work: there may be hundreds, and the device isn't asked of each again
 * at every save.
 */
const seen = new Map<string, Set<string>>();

async function agree(id: string, saved: Saved) {
  const record = saved.record();
  const answers = record?.answers;
  if (!answers) return;
  const keys = answerKeys(answers);
  const past = record.history?.past.answers ?? [];
  const used = new Set([...keys, ...past]);
  const unused = answers.files.filter((key) => !used.has(key));
  for (const key of unused) await removeWorkAnswer(id, key);
  const missing: string[] = [];
  for (const key of keys) {
    if (!(await hasWorkAnswer(id, key))) missing.push(key);
  }
  if (missing.length) {
    let left = await write(id, missing, saved);
    if (left.length && past.length) {
      // What the photo shows comes before what it once did.
      for (const key of past) await removeWorkAnswer(id, key);
      seen.delete(id);
      left = await write(id, left, saved);
    }
    // None of the photo's as it was saved here: a later save says whose they are.
    const layers = saved.layers(left);
    if (layers.length) tellNoRoom(layers);
    else if (!left.length) toldNoRoom = false;
  }
  await writePast(id, past, saved);
  if (unused.length) await saved.without(unused);
}

/** Writes those of a work's history that aren't there, as long as there is room: gone back to without one, a model runs again. */
async function writePast(id: string, past: readonly string[], saved: Saved) {
  const there = new Set(past.filter((key) => seen.get(id)?.has(key)));
  const missing: string[] = [];
  for (const key of past) {
    if (there.has(key)) continue;
    if (await hasWorkAnswer(id, key)) there.add(key);
    else missing.push(key);
  }
  const left = new Set(missing.length ? await write(id, missing, saved) : []);
  for (const key of missing) if (!left.has(key)) there.add(key);
  if (there.size) seen.set(id, there);
  else seen.delete(id);
}

/** The photo closed, and its work is written. */
export const forgetAnswersSeen = (id: string) => seen.delete(id);

/** Writes the files of `keys`; those there was no room for. */
async function write(
  id: string,
  keys: readonly string[],
  saved: Saved,
): Promise<string[]> {
  let room = await roomForFiles();
  const left: string[] = [];
  for (const key of keys) {
    const most = Math.max(room, SMALL_FILE);
    const file = await renderEngine.pictureFile(key, most).catch(() => null);
    if (!saved.record()) return [];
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
    if (!saved.record()) {
      await removeWorkFiles(id);
      return [];
    }
  }
  return left;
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

/** Bytes what models answered takes on the device, for every work kept there as it is now: the files say. */
export async function answersKeptSize(): Promise<number> {
  const works = await loadWorks().catch(() => []);
  let bytes = 0;
  await eachOf(works, 64, async ({ id, keeps, past }) => {
    for (const path of keeps) {
      if (!path.startsWith('answers/') || past.includes(path)) continue;
      const size = await workAnswerSize(id, path.slice(8)).catch(() => 0);
      bytes += size;
    }
  });
  return bytes;
}
