'use client';

import { PickAgainDialog } from '@photo/editor';

import { ImportDialog } from '../../../features/import-photos';
import {
  KeywordDialog,
  NameDialog,
  StackDialog,
} from '../../../features/library';
import { SearchDialog } from '../../../features/look';
import { NewCanvasDialog } from '../../../features/new-canvas';
import { InfoDialogs } from '../../../features/photo-info';

/**
 * Home's dialogs, drawn once over the studio whatever is open: New canvas
 * (⌘N and the desktop app's File › New Canvas reach it from the editor too),
 * Pick the photo again (a work whose photo can't be found), and Import (a
 * folder dropped on the editor asks there too), and what to look for in many
 * photos, what a collection or a keyword is called, and when photos were taken.
 */
export function HomeDialogs() {
  return (
    <>
      <NewCanvasDialog />
      <PickAgainDialog />
      <ImportDialog />
      <SearchDialog />
      <NameDialog />
      <KeywordDialog />
      <StackDialog />
      <InfoDialogs />
    </>
  );
}
