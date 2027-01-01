'use client';

import type { SwatchEntry } from '@photo/engine';
import { toast } from '@photo/ui/components/toast';
import { type ComponentType, useEffect, useState } from 'react';

import {
  retryWhenOnline,
  startVideoStills,
  usePhotoStore,
} from '../../../entities/photo';
import {
  selectAllHere,
  startKeepingPictures,
} from '../../../features/area-selection';
import { downloadSvg } from '../../../features/download-image';
import { openLensFiles } from '../../../features/lens-profile';
import { openLibraryFile } from '../../../features/libraries';
import { startMoveNotices } from '../../../features/move-notice';
import {
  FileDropArea,
  handleBrushFiles,
  handleLensFiles,
  handleLibraryFiles,
  handleLutFiles,
  handleManyPhotos,
  handleSwatchFiles,
  openNewCanvas,
  openPhotoFiles,
  startNoticingFiles,
  startOpeningUnseen,
  usePastePhotos,
} from '../../../features/open-photo';
import { startProposalSync } from '../../../features/proposal';
import {
  FeedbackDialog,
  useFeedbackStore,
} from '../../../features/send-feedback';
import { importSwatches } from '../../../features/swatches';
import { useUndoRedoShortcuts } from '../../../features/undo-redo';
import {
  startBeside,
  startWorkSync,
  startWorksFollowing,
  startWorksOver,
} from '../../../features/works';
import { translate, useT } from '../../../shared/i18n';
import { startKeymap } from '../../../shared/keymap';
import { shortenMiddle } from '../../../shared/lib/format';
import { cn } from '../../../shared/lib/utils';
import { whenQuiet } from '../../../shared/lib/when-quiet';
import {
  loadPanels,
  Place,
  usePanels,
  usePlaceComing,
} from '../../../shared/panels';
import { appMenu, opened } from '../../../shared/platform';
import { openSettings } from '../../../shared/settings';
import { openBrushFiles } from '../../../widgets/brushes';
import {
  askToImport,
  startWatchedFolders,
} from '../../../widgets/import-photos';
import { LeaveDialog, startCloseGuard } from '../../../widgets/leave-guard';
import { openPhotosFile, PHOTOS_FILE } from '../../../widgets/library-file';
import { openLutFiles } from '../../../widgets/luts';
import { useHistoryKeys } from '../lib/history-keys';
import { useOpeningKeys } from '../lib/opening-keys';
import { startStudioPaths } from '../model/navigation';

/** A swatch file's swatches on the photo shown; how many came in. */
function putSwatches(swatches: SwatchEntry[]): number {
  const { activeId } = usePhotoStore.getState();
  return activeId ? (importSwatches(activeId, swatches)?.length ?? 0) : 0;
}

/** Library files brought into the library here, said how many of what they hold are new. */
async function openLibraries(files: File[]) {
  for (const file of files) {
    if (file.name.toLowerCase().endsWith(PHOTOS_FILE)) {
      // One at a time: it asks before anything comes in.
      void openPhotosFile(file);
      continue;
    }
    try {
      const count = await openLibraryFile(file);
      toast.add({
        type: 'success',
        title: count
          ? count === 1
            ? translate('1 item came into the library')
            : translate('{count} items came into the library', { count })
          : translate('The library has all of it already'),
        description: count
          ? translate('Add has them, under Library.')
          : undefined,
      });
    } catch (error) {
      toast.add({
        type: 'error',
        title: translate('Couldn’t read {name}', {
          name: shortenMiddle(file.name),
        }),
        description: error instanceof Error ? error.message : undefined,
      });
    }
  }
}

/**
 * The studio: Home while nothing is open, the editor once a photo is. It
 * draws neither: the distribution registers the screens and their parts in
 * the studio's places (`home`, `editor`, `home-hero`, `dock-end`, `overlay`).
 * What works anywhere lives here: dropping, pasting and the system handing
 * over files, the keymap, Undo and Redo, the app's menu (Settings, File, Help › Send Feedback) and Settings itself, agents' proposals, keeping each photo's work, the studio's address (Back and
 * Forward) and asking before leaving would lose something. `children` is
 * the route's own content, shown on Home.
 */
export function StudioShell({
  children,
  className,
}: {
  children?: React.ReactNode;
  className?: string;
}) {
  const t = useT();
  // The person's keys, read after the first paint; the app menu follows them.
  useEffect(() => startKeymap(), []);
  usePastePhotos();
  useUndoRedoShortcuts();
  useOpeningKeys();
  // Back and Forward by their keys, outside text fields (the desktop app).
  useHistoryKeys();
  // LUTs dropped, pasted or opened: on the photo shown, or among those kept.
  useEffect(() => handleLutFiles(openLutFiles), []);
  // Photoshop brushes: among the person's own.
  useEffect(() => handleBrushFiles(openBrushFiles), []);
  // Lens profiles: their lenses among the person's own.
  useEffect(() => handleLensFiles(openLensFiles), []);
  // A folder dropped, or a great many photos: looked over, then brought in.
  useEffect(() => handleManyPhotos(askToImport), []);
  useEffect(() => handleSwatchFiles(putSwatches), []);
  // A library's file: what it holds, into the one here.
  useEffect(() => handleLibraryFiles(openLibraries), []);
  // Photos the system hands over (the desktop app's File › Open and Finder,
  // the installed web app's "Open with") open like dropped ones.
  useEffect(() => opened().listen((files) => void openPhotoFiles(files)), []);
  // The app's own menu (the desktop app's File menu).
  useEffect(
    () =>
      appMenu()?.listen((command) => {
        if (command === 'new-canvas') openNewCanvas();
        const { activeId } = usePhotoStore.getState();
        if (command === 'export-svg' && activeId) void downloadSvg(activeId);
        if (command.startsWith('turn:') && activeId) {
          // With the editor's own code: Home comes without it.
          const by = Number(command.slice('turn:'.length));
          void import('../../../features/compare-view').then(
            ({ turnStageBy }) => turnStageBy(activeId, by),
          );
        }
        if (command === 'feedback') useFeedbackStore.getState().openFeedback();
        if (command === 'settings') openSettings();
        if (command === 'select-all') selectAllHere();
        // The studio's history, as a browser's Back and Forward move it.
        if (command === 'back') window.history.back();
        if (command === 'forward') window.history.forward();
      }),
    [],
  );
  useEffect(() => startProposalSync(), []);
  // Said when an edit moved the photo under what is on it.
  useEffect(() => startMoveNotices(), []);
  // What is selected, and a mask's edge, keep what they came to.
  useEffect(() => startKeepingPictures(), []);
  // A video's picture on the photo is where its clip starts.
  useEffect(() => startVideoStills(), []);
  // The address follows what shows (Home, a work), and Back and
  // Forward move through it; leaving asks when it would lose something.
  useEffect(() => startStudioPaths(), []);
  useEffect(() => startCloseGuard(), []);
  // Each open photo's work is kept as it changes: Home's Recent.
  useEffect(() => startWorkSync(), []);
  useEffect(() => startWorksOver(), []);
  // What is said of photos, beside their files, where the person wants it.
  useEffect(() => startBeside(), []);
  // Photos that come to the folders the person has watched.
  useEffect(() => startWatchedFolders(), []);
  useEffect(() => startWorksFollowing(), []);
  useEffect(() => startOpeningUnseen(), []);
  // A picture changed in another app is said once the window is back.
  useEffect(() => startNoticingFiles(), []);

  // Layers that waited on the network are drawn once it is back.
  useEffect(() => retryWhenOnline(), []);

  // The editor and the dialogs come once Home is on the screen, or at once
  // for a photo; Home stays till they are here.
  const openId = usePhotoStore((s) => s.activeId);
  const activeId = usePlaceComing('editor') ? null : openId;
  const [Dialogs, setDialogs] = useState<ComponentType | null>(null);
  const asked = !!openId;
  useEffect(() => {
    const bring = async () => {
      const [{ StudioDialogs }] = await Promise.all([
        import('./studio-dialogs'),
        loadPanels(),
      ]);
      setDialogs(() => StudioDialogs);
    };
    if (!asked) return whenQuiet(() => void bring());
    void bring();
  }, [asked]);
  const panels = usePanels();

  return (
    <div
      data-studio={activeId ? 'editor' : 'home'}
      className={cn(
        'relative flex h-dvh flex-col overflow-hidden bg-background text-foreground',
        className,
      )}
    >
      {panels.map((panel) =>
        panel.boot ? <panel.boot key={panel.id} /> : null,
      )}
      <FileDropArea
        label={activeId ? t('Canvas') : t('Home')}
        className="flex min-h-0 flex-1 flex-col"
      >
        {activeId ? (
          <>
            <Place name="editor" photoId={activeId} />
            <Place name="overlay" photoId={activeId} />
          </>
        ) : (
          <Place name="home" content={children} />
        )}
      </FileDropArea>
      {panels.map((panel) =>
        panel.overlay ? <panel.overlay key={panel.id} /> : null,
      )}
      <FeedbackDialog />
      <LeaveDialog />
      {Dialogs ? <Dialogs /> : null}
    </div>
  );
}
