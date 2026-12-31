'use client';

import {
  handlePressFiles,
  type Photo,
  seeThrough,
  setPrinterProfile,
  translate,
} from '@photo/editor';
import { toast } from '@photo/ui/components/toast';
import { useEffect } from 'react';

import {
  endPrint,
  shownOf,
  startPrint,
  usePrint,
} from '../../../shared/model/stage/print';

/**
 * Shows the photo on the stage as it prints while that is on, by its own
 * settings as they change; and puts a printer's profile dropped on the
 * window on it.
 */
export function usePrintView(photo: Photo | undefined) {
  const { on, show, plates, limit } = usePrint();
  const id = photo?.id;
  const color = photo?.layout?.color;
  const seen = photo && on ? shownOf(photo, { show, plates, limit }) : null;
  // Another each time it is worked out: what it says is what counts.
  const key = seen && JSON.stringify(seen);
  useEffect(() => {
    if (!id) return;
    seeThrough(id, color, key ? JSON.parse(key) : null).catch(
      (error: unknown) => {
        endPrint();
        toast.add({
          type: 'error',
          title: translate('Couldn’t show the print'),
          description:
            error instanceof Error ? translate(error.message) : undefined,
        });
      },
    );
  }, [id, color, key]);
  useEffect(() => {
    if (!id) return;
    return () => void seeThrough(id, undefined, null);
  }, [id]);
  // The next photo opened from Home is seen as it is.
  useEffect(() => endPrint, []);
  useEffect(() => {
    if (!id) return;
    return handlePressFiles(async (file) => {
      if (await setPrinterProfile(id, file)) startPrint();
    });
  }, [id]);
}
