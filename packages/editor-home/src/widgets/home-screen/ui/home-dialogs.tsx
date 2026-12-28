'use client';

import { PickAgainDialog } from '@photo/editor';

import { ImportDialog } from '../../../features/import-photos';
import { NewCanvasDialog } from '../../../features/new-canvas';

/**
 * Home's dialogs, drawn once over the studio whatever is open: New canvas
 * (⌘N and the desktop app's File › New Canvas reach it from the editor too),
 * Pick the photo again (a work whose photo can't be found), and Import (a
 * folder dropped on the editor asks there too).
 */
export function HomeDialogs() {
  return (
    <>
      <NewCanvasDialog />
      <PickAgainDialog />
      <ImportDialog />
    </>
  );
}
