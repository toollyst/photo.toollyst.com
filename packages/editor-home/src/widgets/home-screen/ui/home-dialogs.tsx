'use client';

import { goHome, handleTrackFiles, PickAgainDialog } from '@photo/editor';
import { useEffect } from 'react';

import { ImportDialog } from '../../../features/import-photos';
import {
  DuplicatesDialog,
  goToPlace,
  KeywordDialog,
  NameDialog,
  RenameDialog,
  ScanDialog,
  StackDialog,
  WatchDialog,
} from '../../../features/library';
import { SearchDialog } from '../../../features/look';
import { showTrack } from '../../../features/map';
import { NewCanvasDialog } from '../../../features/new-canvas';
import { InfoDialogs } from '../../../features/photo-info';

/**
 * Home's dialogs, drawn once over the studio whatever is open: New canvas
 * (⌘N and the desktop app's File › New Canvas reach it from the editor too),
 * Pick the photo again (a work whose photo can't be found), and Import (a
 * folder dropped on the editor asks there too), and what to look for in many
 * photos, which photos are kept twice, what a collection or a keyword is called, and when photos were taken.
 */
export function HomeDialogs() {
  // A tracklog dropped or opened, wherever: the map shows it.
  useEffect(
    () =>
      handleTrackFiles(async (files) => {
        if (!(await showTrack(files))) return;
        goToPlace({ kind: 'map' });
        goHome();
      }),
    [],
  );
  return (
    <>
      <NewCanvasDialog />
      <PickAgainDialog />
      <ImportDialog />
      <SearchDialog />
      <NameDialog />
      <KeywordDialog />
      <StackDialog />
      <DuplicatesDialog />
      <RenameDialog />
      <ScanDialog />
      <WatchDialog />
      <InfoDialogs />
    </>
  );
}
