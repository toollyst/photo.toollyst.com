import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { usePhotoStore } from '../../src/entities/photo/model/store';

/*
 * A picture taken off the screen has often just begun to be read by the
 * `<img>` that shows it: let go at once, its address reads as nothing (a
 * broken thumbnail, "ERR_FILE_NOT_FOUND" in the console). Seen on a Mac's
 * GPU, where the next picture comes that soon.
 */

const result = (thumbUrl: string) =>
  ({ width: 1, height: 1, thumbUrl, chain: thumbUrl }) as never;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it('lets go of a layer’s last thumbnail only once the next one is on screen', () => {
  const revoked = vi.spyOn(URL, 'revokeObjectURL').mockReturnValue(undefined);
  const { setStepResults } = usePhotoStore.getState();
  setStepResults('photo', { step: result('blob:one') }, []);
  setStepResults('photo', { step: result('blob:two') }, []);
  expect(revoked).not.toHaveBeenCalled();

  vi.runAllTimers();
  expect(revoked.mock.calls).toEqual([['blob:one']]);
});
