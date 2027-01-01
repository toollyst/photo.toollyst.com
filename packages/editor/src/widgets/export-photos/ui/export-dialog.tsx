'use client';

import type { SaveFolder } from '@photo/platform';
import { toast } from '@photo/ui/components/toast';
import { useEffect, useMemo, useState } from 'react';

import { rememberExportSettings } from '../../../features/download-image';
import { useT } from '../../../shared/i18n';
import { useIsPhone } from '../../../shared/lib/hooks/use-phone';
import { saveFolders } from '../../../shared/platform';
import { SplitDialog, SplitScreen } from '../../../shared/ui/split-dialog';
import { plannedNames } from '../lib/planned';
import { closeExport, useExportAsk } from '../model/ask';
import { type Existing, folderName, messageOf } from '../model/export';
import { keepHow, keptHow } from '../model/kept';
import { placeFor } from '../model/place';
import { canKeepUp, editedNow, keepUpWith } from '../model/published';
import { runExport } from '../model/run';
import { useChoice } from '../model/use-choice';
import { Presets } from './presets';
import { Preview } from './preview';
import { ExportSettingsForm } from './settings';
import { Where } from './where';

/** How many of the files there will be are in the folder already, by name. */
function useThere(
  ids: readonly string[],
  runs: ReturnType<typeof useChoice>['runs'],
  folder: SaveFolder | null,
) {
  const [there, setThere] = useState(0);
  useEffect(() => {
    const folders = saveFolders();
    if (!folders || !folder) return setThere(0);
    let isAsked = true;
    const count = async () => {
      let found = 0;
      for (const { name, settings } of runs) {
        const inside = runs.length > 1 ? folderName(name) : undefined;
        const taken = new Set(
          (await folders.names(folder, inside)).map((each) =>
            each.toLowerCase(),
          ),
        );
        found += plannedNames(ids, settings).filter((each) =>
          taken.has(each.toLowerCase()),
        ).length;
      }
      return found;
    };
    const timer = setTimeout(() => {
      // One that may not be read yet is told of once it is.
      void count()
        .catch(() => 0)
        .then((found) => isAsked && setThere(found));
    }, 200);
    return () => {
      isAsked = false;
      clearTimeout(timer);
    };
  }, [ids, runs, folder]);
  return there;
}

function ExportScreen({ ids }: { ids: readonly string[] }) {
  const t = useT();
  const phone = useIsPhone();
  const [before] = useState(keptHow);
  const choice = useChoice(before.on);
  const { runs, settings, change } = choice;
  const folders = saveFolders();
  const [folder, setFolder] = useState(folders ? before.folder : null);
  const [existing, setExisting] = useState<Existing>(before.existing);
  const [keepsUp, setKeepsUp] = useState(before.keepUp);
  const isKept = canKeepUp(ids, runs);
  const there = useThere(ids, runs, folder);
  const files = useMemo(() => ids.length * runs.length, [ids, runs]);

  const submit = async () => {
    const to = await placeFor(folder, existing, phone);
    if (!to) return;
    keepHow({
      on: choice.on.slice(),
      folder: to.kind === 'folder' ? to.folder : null,
      existing,
      keepUp: keepsUp,
    });
    void rememberExportSettings(settings);
    closeExport();
    const edited = editedNow();
    const exported = await runExport({ ids, runs, to });
    if (exported && to.kind === 'folder' && keepsUp && isKept) {
      await keepUpWith(to.folder, runs, ids, edited, exported).catch((error) =>
        toast.add({
          type: 'error',
          title: t('The folder can’t be kept up with'),
          description: t(messageOf(error)),
        }),
      );
    }
  };

  return (
    <SplitScreen
      title={t('Export')}
      description={t('The file as it will be, made just now.')}
      photos={<Preview ids={ids} settings={settings} onChange={change} />}
      submit={{
        label:
          files === 1
            ? t('Export 1 photo')
            : runs.length === 1
              ? t('Export {count} photos', { count: ids.length })
              : t('Export {count} files', { count: files }),
        run: () => void submit(),
      }}
      onClose={closeExport}
    >
      <Presets choice={choice} />
      <Where
        folder={folder}
        onFolder={setFolder}
        existing={existing}
        onExisting={setExisting}
        there={there}
        isShared={phone}
        keepsUp={isKept ? keepsUp : null}
        onKeepsUp={setKeepsUp}
      />
      <ExportSettingsForm settings={settings} onChange={change} />
    </SplitScreen>
  );
}

/**
 * Exporting photos, open or not: the file one of them will be on the left,
 * and on the right the presets it is made by, where it goes and all that
 * can be set. It goes on after the dialog closes.
 */
export function ExportDialog() {
  const ids = useExportAsk((s) => s.ids);
  return (
    <SplitDialog open={!!ids} onClose={closeExport}>
      {ids ? <ExportScreen ids={ids} /> : null}
    </SplitDialog>
  );
}
