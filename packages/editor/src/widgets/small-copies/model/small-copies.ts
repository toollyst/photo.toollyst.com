import { renderEngine } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import {
  changeSmall,
  loadSmall,
  readWorkRecordOf,
  removeWorkSmall,
  writeWorkSmall,
} from '../../../entities/work';
import { pictureOfFile, smallAs } from '../../../features/open-photo';
import { worksWritten } from '../../../features/works';
import { translate } from '../../../shared/i18n';
import { eachOf } from '../../../shared/lib/each-of';
import { isRaw } from '../../../shared/lib/image';
import { rawCameraData } from '../../../shared/lib/raw';
import { photoSources } from '../../../shared/platform';

/*
 * Lightroom's Smart Previews: a photo kept small beside its work because the
 * person asked, to be edited while its file is away (a disk left at home).
 * A camera RAW's is its camera data, so its light and white balance are
 * still set as on the RAW itself.
 */

/** As Lightroom's. */
const SIDE = 2560;
/** A RAW takes the memory of its whole picture while it is read. */
const AT_ONCE = 2;

/** Makes one photo's small copy. False when its file can't be read, or needs none. */
async function keepOne(id: string): Promise<boolean> {
  const record = await readWorkRecordOf(id);
  if (record?.source.kind !== 'file' || !record.source.ref) return false;
  const { source } = record;
  const found = await photoSources().open(record.source.ref);
  if (!(found instanceof File) || source.project) return false;
  const file = found.type
    ? found
    : new File([found], found.name, { type: source.type });
  let small: Blob;
  let side = Math.min(SIDE, Math.max(record.width, record.height));
  if (isRaw(file)) {
    small = await renderEngine.smallRaw(await rawCameraData(file), SIDE);
    side = SIDE;
  } else {
    const scale = side / Math.max(record.width, record.height);
    small = await renderEngine.smallPicture(
      await pictureOfFile(file),
      Math.max(1, Math.round(record.width * scale)),
      Math.max(1, Math.round(record.height * scale)),
      smallAs(source.type, 0.92),
    );
  }
  await writeWorkSmall(id, small);
  await changeSmall((all) => ({ ...all, [id]: { side, bytes: small.size } }));
  return true;
}

/**
 * Keeps photos small too, those that are already as they are. `onDone`
 * hears how many are done; `signal` ends it. Those it kept, and those whose
 * files it couldn't read.
 */
export async function keepSmall(
  ids: readonly string[],
  {
    onDone,
    signal,
  }: { onDone?: (done: number) => void; signal?: AbortSignal } = {},
): Promise<{ kept: string[]; failed: string[] }> {
  await worksWritten();
  const known = await loadSmall();
  const kept: string[] = [];
  const failed: string[] = [];
  let done = 0;
  await eachOf(new Set(ids), AT_ONCE, async (id) => {
    if (signal?.aborted) return;
    if (!known[id]) {
      const ok = await keepOne(id).catch(() => false);
      (ok ? kept : failed).push(id);
    }
    onDone?.(++done);
  });
  return { kept, failed };
}

/** Lets small copies go; the photos' own files are all there is again. */
export async function removeSmall(ids: readonly string[]): Promise<void> {
  const gone = new Set(ids);
  await changeSmall((all) =>
    Object.fromEntries(Object.entries(all).filter(([id]) => !gone.has(id))),
  );
  await eachOf(gone, 16, (id) => removeWorkSmall(id));
}

/** Keeps photos small, saying how far it is with Stop, then what came of it. */
export async function runKeepSmall(ids: readonly string[]): Promise<void> {
  const stop = new AbortController();
  const said = (done: number) => ({
    title: translate('Making small copies…'),
    description: translate('{done} of {total}', { done, total: ids.length }),
  });
  const busy = toast.add({
    type: 'loading',
    ...said(0),
    timeout: 0,
    actionProps: {
      children: translate('Stop'),
      onClick: () => stop.abort(),
    },
  });
  try {
    const { kept, failed } = await keepSmall(ids, {
      signal: stop.signal,
      onDone: (done) => toast.update(busy, said(done)),
    });
    toast.close(busy);
    toast.add({
      type: failed.length ? 'warning' : 'success',
      title:
        kept.length === 1
          ? translate('1 photo is kept small too')
          : translate('{count} photos are kept small too', {
              count: kept.length,
            }),
      description: failed.length
        ? translate('{count} couldn’t be read.', { count: failed.length })
        : translate('You can edit them while their files are away.'),
    });
  } catch {
    toast.close(busy);
    toast.add({
      type: 'error',
      title: translate('The small copies couldn’t be kept'),
      description: translate('Try again.'),
    });
  }
}
