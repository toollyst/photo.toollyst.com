'use client';

import type { DataSet, DocumentVariable } from '@photo/doc';
import {
  cn,
  type Photo,
  pickFiles,
  pickPhotoFiles,
  pickPhotoFolder,
  rowDocument,
  SplitDialog,
  useDelayed,
  usePhotoStore,
  useSheetFiles,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import { DialogDescription, DialogTitle } from '@photo/ui/components/dialog';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { Spinner } from '@photo/ui/components/spinner';
import {
  FolderIcon,
  ImagesIcon,
  SheetIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import {
  type ClipboardEvent,
  type DragEvent,
  useEffect,
  useId,
  useMemo,
  useState,
} from 'react';

import { useVersionPicture } from '../../../shared/lib/use/use-version-picture';
import { BarChip } from '../../../shared/ui/glass';
import { VersionPicture } from '../../../shared/ui/version-picture';
import { useSheetProblems } from '../model/problems';
import {
  callRowsBy,
  closeSheet,
  dropSheet,
  exportRows,
  putSheetText,
  takeSheetFiles,
  useSheet,
} from '../model/sheet';
import { SheetRows } from './sheet-rows';

/** As large as the row's picture shows, on a dense screen. */
const SIDE = 1200;
const NO_ROWS: DataSet[] = [];
const NO_COLUMNS: DocumentVariable[] = [];
const BUTTON = 'gap-1.5 pointer-coarse:h-11';

/** Opens a sheet's file, and pictures its cells name, or a folder of them. */
function Sources({ photo, first }: { photo: Photo; first?: boolean }) {
  const t = useT();
  const files = useSheetFiles((s) => s.of[photo.id]);
  const take = (picked: readonly File[]) =>
    void takeSheetFiles(photo.id, picked);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Button
        type="button"
        size="sm"
        variant={first ? 'default' : 'outline'}
        onClick={() =>
          void pickFiles({
            accept: '.csv,.tsv,.txt,text/csv',
            multiple: true,
          }).then(take)
        }
        className={BUTTON}
      >
        <SheetIcon />
        {t('Open a sheet…')}
      </Button>
      {first ? null : (
        <>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void pickPhotoFiles().then((f) => f && take(f))}
            className={BUTTON}
          >
            <ImagesIcon />
            {t('Add its pictures…')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void pickPhotoFolder().then((f) => f && take(f))}
            className={cn(BUTTON, 'max-sm:hidden')}
          >
            <FolderIcon />
            {t('A folder of them…')}
          </Button>
          {files?.size ? (
            <span className="px-1 text-xs whitespace-nowrap text-muted-foreground tabular-nums">
              {files.size === 1
                ? t('1 picture added')
                : t('{count} pictures added', { count: files.size })}
            </span>
          ) : null}
        </>
      )}
    </div>
  );
}

/** The picture of the row picked, as its file will be. */
function RowPicture({ photo, row }: { photo: Photo; row: DataSet }) {
  const t = useT();
  const files = useSheetFiles((s) => s.of[photo.id]);
  // A picture put there since makes it another.
  const { picture, coming, why } = useVersionPicture(
    photo,
    {
      id: `${row.id} ${files?.size ?? 0}`,
      make: (now) => rowDocument(now, row.id),
      alone: true,
    },
    SIDE,
  );
  const slow = useDelayed(coming);
  return (
    <figure
      data-row-picture={row.id}
      aria-busy={coming}
      className="m-0 flex min-h-0 flex-1 flex-col gap-2"
    >
      <div className="relative min-h-0 flex-1 overflow-hidden rounded-lg bg-muted">
        {picture ? (
          <VersionPicture
            picture={picture}
            className="absolute inset-0 object-contain"
          />
        ) : why ? (
          <p
            role="alert"
            className="absolute inset-0 m-0 grid place-items-center p-6 text-center text-xs text-muted-foreground [overflow-wrap:anywhere]"
          >
            {t(why)}
          </p>
        ) : null}
        {slow ? (
          <Spinner className="absolute top-2 right-2 size-4 rounded-full bg-black/50 p-0.5 text-white" />
        ) : null}
      </div>
      <figcaption className="text-xs [overflow-wrap:anywhere]">
        {row.name}
      </figcaption>
    </figure>
  );
}

/** What the files are called by: a column's words, or their numbers. */
function CalledBy({
  photo,
  columns,
}: {
  photo: Photo;
  columns: readonly DocumentVariable[];
}) {
  const t = useT();
  const id = useId();
  return (
    <div className="flex items-center gap-2 pointer-coarse:min-h-11">
      <label htmlFor={id} className="text-xs whitespace-nowrap">
        {t('Files are called by')}
      </label>
      <NativeSelect
        size="sm"
        id={id}
        value={photo.variables?.named ?? ''}
        onChange={(event) => callRowsBy(photo.id, event.target.value || null)}
        className="min-w-0 flex-1 [&>select]:text-xs pointer-coarse:[&>select]:h-11!"
      >
        <NativeSelectOption value="">{t('Their number')}</NativeSelectOption>
        {columns.map((column) => (
          <NativeSelectOption key={column.id} value={column.id}>
            {column.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  );
}

function Empty({ photo }: { photo: Photo }) {
  const t = useT();
  return (
    <div className="grid flex-1 place-items-center px-5 pb-5">
      <div className="grid max-w-md justify-items-center gap-3 rounded-2xl border border-dashed p-8 text-center max-sm:p-5">
        <SheetIcon className="size-7 text-muted-foreground" />
        <p className="m-0 text-(length:--text-ui) font-medium [overflow-wrap:anywhere]">
          {t('Copy cells from a spreadsheet and paste them here')}
        </p>
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Its first row names the columns. A column called as a layer is goes to that layer: its words, its picture, or whether it shows.',
          )}
        </p>
        <Sources photo={photo} first />
      </div>
    </div>
  );
}

function SheetScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const { id: photoId, variables } = photo;
  const rows = variables?.sets ?? NO_ROWS;
  const columns = variables?.list ?? NO_COLUMNS;
  const isThere = rows.length > 0 && columns.length > 0;
  const { problems, done } = useSheetProblems(photo);
  const [picked, setPicked] = useState<string | null>(null);
  const [only, setOnly] = useState(false);
  const linked = columns.some(({ layer }) => layer);
  const shown = useMemo(
    () => (only ? rows.filter(({ id }) => problems.has(id)) : rows),
    [only, rows, problems],
  );
  const row = rows.find(({ id }) => id === picked) ?? shown[0] ?? rows[0];
  const count = problems.size;
  return (
    <>
      <div className="flex min-w-0 flex-col gap-1 px-5 pt-5 pr-14 pb-3">
        <DialogTitle className="text-(length:--text-title) font-medium whitespace-nowrap">
          {t('Many from a sheet')}
        </DialogTitle>
        <DialogDescription className="m-0 text-xs [overflow-wrap:anywhere]">
          {t('This design once for each row, a file each.')}
        </DialogDescription>
      </div>
      {isThere ? (
        <>
          <div className="px-5 pb-3">
            <Sources photo={photo} />
          </div>
          <div className="flex min-h-0 flex-1 border-t max-sm:flex-col">
            <div className="flex min-h-0 w-2/5 max-w-md min-w-0 flex-col gap-3 p-5 max-sm:h-[34dvh] max-sm:w-full max-sm:max-w-none max-sm:flex-none max-sm:py-3">
              {row ? <RowPicture photo={photo} row={row} /> : null}
              <CalledBy photo={photo} columns={columns} />
            </div>
            <SheetRows
              photo={photo}
              columns={columns}
              rows={shown}
              problems={problems}
              picked={row?.id ?? null}
              onPick={setPicked}
            />
          </div>
        </>
      ) : (
        <Empty photo={photo} />
      )}
      <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t px-5 py-3.5">
        {isThere ? (
          <div className="mr-auto flex min-w-0 flex-wrap items-center gap-1">
            <p
              role="status"
              data-sheet-says
              className="m-0 flex items-center gap-1.5 text-xs [overflow-wrap:anywhere]"
            >
              {!linked ? (
                t('Say which layer each column goes to, over the column.')
              ) : count ? (
                <>
                  <TriangleAlertIcon className="size-3.5 shrink-0 text-warning" />
                  {count === 1
                    ? t('1 row won’t come out as it says')
                    : t('{count} rows won’t come out as they say', { count })}
                </>
              ) : done ? (
                t('Every row has what it says')
              ) : (
                t('Looking at the rows…')
              )}
            </p>
            {count && linked ? (
              <BarChip
                pressed={only}
                onClick={() => setOnly(!only)}
                className="h-7 px-2 text-xs"
              >
                {t('Only these')}
              </BarChip>
            ) : null}
          </div>
        ) : null}
        {isThere ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => dropSheet(photoId)}
            className="pointer-coarse:h-11"
          >
            {t('Take the sheet off')}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          onClick={closeSheet}
          className={cn('pointer-coarse:h-11', isThere && 'max-sm:hidden')}
        >
          {t('Close')}
        </Button>
        {isThere ? (
          <Button
            type="button"
            disabled={!linked}
            onClick={() => exportRows(photoId, rows)}
            className="tabular-nums pointer-coarse:h-11"
          >
            {rows.length === 1
              ? t('Make 1 picture…')
              : t('Make {count} pictures…', { count: rows.length })}
          </Button>
        ) : null}
      </div>
    </>
  );
}

const isWriting = (target: EventTarget) =>
  target instanceof HTMLElement &&
  !!target.closest('input, textarea, [contenteditable]');

/**
 * Fills the design from a spreadsheet: pasted, opened or dropped here, its
 * columns go to layers, each row is a picture, looked at before any is made,
 * and all of them are made into files by the export's settings.
 */
export function SheetDialog({ photoId }: { photoId: string }) {
  const t = useT();
  const open = useSheet((s) => s.photoId === photoId);
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const [over, setOver] = useState(false);
  // Left with the photo: it doesn't open by itself when that is back.
  useEffect(() => closeSheet, []);
  if (!photo) return null;
  const onPaste = (event: ClipboardEvent) => {
    const files = [...event.clipboardData.files];
    // A spreadsheet copies a picture of its cells too: the words are meant.
    const text = event.clipboardData.getData('text/plain');
    if (isWriting(event.target) || (!text.trim() && !files.length)) return;
    event.preventDefault();
    event.nativeEvent.stopImmediatePropagation();
    if (text.trim()) putSheetText(photoId, text);
    else void takeSheetFiles(photoId, files);
  };
  const onDrag = (event: DragEvent, now: boolean) => {
    event.preventDefault();
    event.stopPropagation();
    setOver(now);
  };
  return (
    <SplitDialog open={open} onClose={closeSheet}>
      <section
        data-sheet
        aria-label={t('Many from a sheet')}
        onPaste={onPaste}
        onDragOver={(event) => onDrag(event, true)}
        onDragLeave={(event) => onDrag(event, false)}
        onDrop={(event) => {
          onDrag(event, false);
          void takeSheetFiles(photoId, [...event.dataTransfer.files]);
        }}
        className={cn(
          'flex min-h-0 flex-1 flex-col',
          over && 'bg-accent/40 ring-2 ring-brand ring-inset',
        )}
      >
        <SheetScreen photo={photo} />
      </section>
    </SplitDialog>
  );
}
