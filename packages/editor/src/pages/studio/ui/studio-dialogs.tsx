'use client';

import { WorkVideoDialog } from '../../../features/work-video';
import {
  ExportDialog,
  PagesDialog,
  PublishedDialog,
} from '../../../widgets/export-photos';
import { PhotosFileDialog } from '../../../widgets/library-file';
import { MergeDialog } from '../../../widgets/merge-photos';
import {
  LittlePanel,
  PasteDialog,
  PlayDialog,
} from '../../../widgets/put-on-photos';
import { SettingsDialog } from '../../../widgets/settings-dialog';

/** The studio's larger dialogs: closed as it opens, so their code comes after the first screen (`StudioShell`). */
export function StudioDialogs() {
  return (
    <>
      <SettingsDialog />
      <PasteDialog />
      <PlayDialog />
      <LittlePanel />
      <ExportDialog />
      <PublishedDialog />
      <PagesDialog />
      <MergeDialog />
      <WorkVideoDialog />
      <PhotosFileDialog />
    </>
  );
}
