'use client';

import { ExportDialog, PagesDialog } from '../../../widgets/export-photos';
import { MergeDialog } from '../../../widgets/merge-photos';
import { PasteDialog, PlayDialog } from '../../../widgets/put-on-photos';
import { SettingsDialog } from '../../../widgets/settings-dialog';

/** The studio's larger dialogs: closed as it opens, so their code comes after the first screen (`StudioShell`). */
export function StudioDialogs() {
  return (
    <>
      <SettingsDialog />
      <PasteDialog />
      <PlayDialog />
      <ExportDialog />
      <PagesDialog />
      <MergeDialog />
    </>
  );
}
