'use client';

import type { SaveFolder } from '@photo/platform';
import { Button } from '@photo/ui/components/button';
import { Checkbox } from '@photo/ui/components/checkbox';
import { FolderIcon } from 'lucide-react';

import { msg, useT } from '../../../shared/i18n';
import { saveFolders } from '../../../shared/platform';
import { ChoiceRow } from '../../../shared/ui/setting-rows';
import { Section } from '../../../shared/ui/split-dialog';
import type { Existing } from '../model/export';

const EXISTING = [
  { value: 'rename', label: msg('Give a new name') },
  { value: 'replace', label: msg('Replace it') },
  { value: 'skip', label: msg('Leave it, skip') },
] as const;

/** Where the files go: a folder, picked here, or the downloads. */
export function Where({
  folder,
  onFolder,
  existing,
  onExisting,
  there,
  isShared,
  keepsUp,
  onKeepsUp,
}: {
  folder: SaveFolder | null;
  onFolder: (folder: SaveFolder) => void;
  existing: Existing;
  onExisting: (existing: Existing) => void;
  /** How many files of these names the folder has already. */
  there: number;
  /** A phone's: they go to the share sheet. */
  isShared: boolean;
  /** Whether the folder is kept up with from now on; null: what goes there can't be. */
  keepsUp?: boolean | null;
  onKeepsUp?: (on: boolean) => void;
}) {
  const t = useT();
  const folders = saveFolders();
  // An app with a file manager has no downloads to put them in.
  const isFolderOnly = !!folders?.show;
  return (
    <Section title={t('Where to')}>
      {folders ? (
        <>
          <div className="flex min-h-9 items-center gap-2">
            <FolderIcon
              aria-hidden
              className="size-4 shrink-0 text-muted-foreground"
            />
            <span
              data-export-folder
              className="min-w-0 flex-1 text-(length:--text-ui) [overflow-wrap:anywhere]"
            >
              {folder?.name ??
                (isFolderOnly ? t('Not picked yet') : t('Downloads'))}
            </span>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                void folders.pick().then((picked) => picked && onFolder(picked))
              }
              className="shrink-0 pointer-coarse:h-11"
            >
              {folder ? t('Change…') : t('Pick a folder…')}
            </Button>
          </div>
          {folder ? (
            <>
              <ChoiceRow
                label={t('If one is there')}
                value={existing}
                options={EXISTING}
                onChange={onExisting}
              />
              {there ? (
                <p
                  role="status"
                  className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]"
                >
                  {there === 1
                    ? t('1 file by these names is there already.')
                    : t('{count} files by these names are there already.', {
                        count: there,
                      })}
                </p>
              ) : null}
              {keepsUp !== null && onKeepsUp ? (
                // biome-ignore lint/a11y/noLabelWithoutControl: the checkbox is in it
                <label className="flex items-start gap-2.5 text-(length:--text-ui) pointer-coarse:min-h-11">
                  <Checkbox
                    checked={keepsUp}
                    onCheckedChange={onKeepsUp}
                    className="mt-0.5"
                  />
                  <span className="[overflow-wrap:anywhere]">
                    {t(
                      'Keep up with this folder: photos edited later can be exported to it again at a press.',
                    )}
                  </span>
                </label>
              ) : null}
            </>
          ) : null}
        </>
      ) : (
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {isShared
            ? t('You choose where to send them once they are ready.')
            : t('To the downloads: one file, or several in a ZIP.')}
        </p>
      )}
    </Section>
  );
}
