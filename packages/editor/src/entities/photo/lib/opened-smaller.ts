import type { Size } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';

import { deviceTitle, hostWords } from '../../../shared/host';
import { translate } from '../../../shared/i18n';
import { formatDimensions, shortenMiddle } from '../../../shared/lib/format';

/*
 * A file larger than this device edits opens at the largest size it can
 * (the render worker's `fitScale`, until the engine draws in tiles), as
 * photo apps do on phones. Never in silence: the person is told as it
 * opens, and each photo keeps what it was, for the agent to be told.
 */

/** A photo that opened smaller than its file: the file's size, and the size it is edited at. */
export type OpenedSmaller = { name: string; from: Size; to: Size };

const smaller = new Map<string, { from: Size; to: Size }>();

/** Notes that photo `photoId` opened at `to` from a file of `from`. */
export function noteOpenedSmaller(photoId: string, from: Size, to: Size) {
  smaller.set(photoId, { from, to });
}

/** The photo closed, or was never kept. */
export function forgetOpenedSmaller(photoId: string) {
  smaller.delete(photoId);
}

/** How photo `photoId` opened smaller than its file; undefined when it opened at its size. */
export const openedSmallerOf = (photoId: string) => smaller.get(photoId);

/** What an agent is told of a photo that opened smaller than its file, in English. */
export function openedSmallerNote(opened: { from: Size; to: Size }): string {
  return `The file is ${opened.from.width} × ${opened.from.height} px, larger than this device edits yet: it opened at ${opened.to.width} × ${opened.to.height} px, and saves at that size.`;
}

const dimensions = ({ width, height }: Size) => formatDimensions(width, height);

/**
 * Tells the person photos opened smaller than their files, once for all
 * of them, so the smaller download is expected.
 */
export function tellOpenedSmaller(opened: readonly OpenedSmaller[]) {
  const [first] = opened;
  if (!first) return;
  toast.add({
    type: 'info',
    title:
      opened.length === 1
        ? translate('Opened at a smaller size')
        : translate('{count} photos opened at a smaller size', {
            count: opened.length,
          }),
    description:
      opened.length === 1
        ? translate(
            '{name} is {from}. {device} edits it at {to}, and saves it at that size.',
            {
              name: shortenMiddle(first.name),
              from: dimensions(first.from),
              device: translate(deviceTitle()),
              to: dimensions(first.to),
            },
          )
        : translate(
            'They are larger than {device} can edit, so they are edited and saved at the largest size it can.',
            { device: translate(hostWords().device) },
          ),
    timeout: 8000,
  });
}
