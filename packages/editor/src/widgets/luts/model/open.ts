import { renderEngine } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { importLuts, openedLut } from '../../../entities/lut';
import { usePhotoStore } from '../../../entities/photo';
import { forgetUnusedRefs } from '../../../features/works';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { checkLutSize, lutName } from '../../../shared/lib/lut-file';
import { heldTool, takeTool } from '../../../shared/tools';
import { addLuts, loadLutLibrary } from './library';
import { noteLutUsed, putLutOn } from './put';
import { LUT_BROWSER } from './tool';

/** How long reading one may take before it says so. */
const SLOW_MS = 400;

/** One LUT file on the photo shown, and among the ones the person keeps. */
async function putFileOn(photoId: string, file: File) {
  const name = shortenMiddle(file.name);
  const stop = new AbortController();
  let busy: string | null = null;
  const slow = setTimeout(() => {
    busy = toast.add({
      type: 'loading',
      title: translate('Reading {name}…', { name }),
      timeout: 0,
      actionProps: {
        children: translate('Cancel'),
        onClick: () => stop.abort(),
      },
    });
  }, SLOW_MS);
  try {
    checkLutSize(file);
    const read = await renderEngine.readLut(file, {
      whole: true,
      first: true,
      signal: stop.signal,
    });
    await putLutOn(photoId, openedLut(lutName(file), read));
    // Read once: the library takes what was read.
    await loadLutLibrary();
    const kept = await importLuts([file], { read: async () => read });
    for (const { id } of kept.luts) noteLutUsed(id);
    void forgetUnusedRefs(kept.loose).catch(() => {});
  } catch (error) {
    if (stop.signal.aborted) return;
    toast.add({
      type: 'error',
      title: translate('Couldn’t read {name}', { name }),
      description:
        error instanceof Error
          ? translate(error.message)
          : translate('It is not a .cube file.'),
    });
  } finally {
    clearTimeout(slow);
    if (busy) toast.close(busy);
  }
}

/**
 * What `.cube` files dropped, pasted, picked or opened by the system do:
 * one goes on the photo shown; several, or any with no photo shown, go
 * among the LUTs the person keeps, which open to pick from over a photo.
 */
export async function openLutFiles(files: File[]) {
  const { activeId } = usePhotoStore.getState();
  if (activeId && files.length === 1) {
    await putFileOn(activeId, files[0]);
    return;
  }
  const held = activeId && heldTool(activeId);
  await addLuts(files);
  const now = usePhotoStore.getState().activeId;
  // Not over what the person took in hand, or closed, while they were read.
  if (now && now === activeId && heldTool(now) === held) {
    takeTool(now, LUT_BROWSER);
  }
}
