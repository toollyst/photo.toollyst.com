import {
  type Edit,
  linkColumn,
  nameRowsBy,
  type PhotoDocument,
  putDataSheet,
  removeSheet,
  setSheetCell,
  type VariableKind,
} from '@photo/doc';
import {
  addSheetFiles,
  askExport,
  isPhotoFile,
  pictureOfFile,
  translate,
  usePhotoStore,
  versionId,
} from '@photo/editor';
import { parseTable } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { create } from 'zustand';

import { isTableFile, isWorkbook, tableText } from '../lib/table-file';

/* The window that fills a design from a sheet, and what is done in it: each one undo. */

/** The photo it is open for. */
export const useSheet = create<{ photoId: string | null }>(() => ({
  photoId: null,
}));
export const openSheet = (photoId: string) => useSheet.setState({ photoId });
export const closeSheet = () => useSheet.setState({ photoId: null });

const edit = <Result>(
  photoId: string,
  make: (now: PhotoDocument) => Edit<Result> | null,
) => usePhotoStore.getState().edit(photoId, make);

/** A sheet's text as the photo's; says so when there is no row in it. */
export function putSheetText(photoId: string, text: string): boolean {
  const made = edit(photoId, (now) => putDataSheet(now, parseTable(text)));
  if (made) return true;
  toast.add({
    type: 'error',
    title: translate('No rows in that sheet'),
    description: translate(
      'Its first row names the columns; each row under it is one picture.',
    ),
  });
  return false;
}

/** Takes files put on the window: a sheet's as the sheet, pictures as those its cells name. */
export async function takeSheetFiles(photoId: string, files: readonly File[]) {
  const pictures = files.filter(isPhotoFile);
  addSheetFiles(
    photoId,
    pictures.map((file) => ({
      name: file.name,
      read: () => pictureOfFile(file),
    })),
  );
  const table = files.find(isTableFile);
  if (table) {
    putSheetText(photoId, tableText(new Uint8Array(await table.arrayBuffer())));
    return;
  }
  if (files.some(isWorkbook)) {
    toast.add({
      type: 'info',
      title: translate('Copy the cells and paste them here'),
      description: translate('Or save the workbook as CSV and open that.'),
    });
    return;
  }
  if (pictures.length) return;
  toast.add({
    type: 'info',
    title: translate('Nothing in it to use'),
    description: translate('Open a CSV or TSV sheet, and pictures it names.'),
  });
}

export const linkSheetColumn = (
  photoId: string,
  id: string,
  to: { kind: VariableKind; layer: string } | null,
) => void edit(photoId, (now) => linkColumn(now, id, to));

export const callRowsBy = (photoId: string, id: string | null) =>
  void edit(photoId, (now) => nameRowsBy(now, id));

export const writeCell = (
  photoId: string,
  row: string,
  column: string,
  words: string,
) => void edit(photoId, (now) => setSheetCell(now, row, column, words));

export const dropSheet = (photoId: string) =>
  void edit(photoId, (now) => removeSheet(now));

/** Closes the window and asks how the rows are exported, a file each. */
export function exportRows(photoId: string, rows: readonly { id: string }[]) {
  closeSheet();
  askExport(rows.map(({ id }) => versionId(photoId, { kind: 'row', id })));
}
