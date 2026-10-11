'use client';

import type { Lut } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { useEffect } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { loadWorks } from '../../../entities/work';
import { downloadSvg } from '../../../features/download-image';
import { saveSample } from '../../../features/making';
import {
  FileDropArea,
  handleLutFiles,
  openNewCanvas,
  openPhotoFiles,
  usePastePhotos,
} from '../../../features/open-photo';
import { importSharedRecipe } from '../../../features/presets';
import { startProposalSync } from '../../../features/proposal';
import {
  FeedbackDialog,
  useFeedbackStore,
} from '../../../features/send-feedback';
import { useUndoRedoShortcuts } from '../../../features/undo-redo';
import { migratePhotoHistory, startWorkSync } from '../../../features/works';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { Place, panels } from '../../../shared/panels';
import { appMenu, opened } from '../../../shared/platform';
import { openSettings } from '../../../shared/settings';
import { LeaveDialog, startCloseGuard } from '../../../widgets/leave-guard';
import { SettingsDialog } from '../../../widgets/settings-dialog';
import { startStudioPaths } from '../model/navigation';

/** A dropped or pasted LUT goes on the photo being edited, as a layer. */
function putLut(lut: Lut) {
  const tool = getTool('apply-lut');
  const { activeId, photos, insertStep } = usePhotoStore.getState();
  const photo = activeId ? photos[activeId] : undefined;
  if (tool && photo) insertStep(photo.id, tool.id, photo.steps.length, { lut });
}

/**
 * The studio: Home while nothing is open, the editor once a photo is. It
 * draws neither: the distribution registers the screens and their parts in
 * the studio's places (`home`, `editor`, `home-hero`, `dock-end`, `overlay`).
 * What works anywhere lives here: dropping, pasting and the system handing
 * over files, Undo and Redo, the app's menu (Settings, File, Help › Send Feedback) and Settings itself, agents' proposals, recipe
 * links, keeping each photo's work, the studio's address (Back and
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
  usePastePhotos();
  useUndoRedoShortcuts();
  useEffect(() => handleLutFiles(putLut), []);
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
        if (command === 'save-as-sample' && activeId) void saveSample(activeId);
        if (command === 'feedback') useFeedbackStore.getState().openFeedback();
        if (command === 'settings') openSettings();
      }),
    [],
  );
  useEffect(() => startProposalSync(), []);
  // The address follows what shows (Home, a sample, a work), and Back and
  // Forward move through it; leaving asks when it would lose something.
  useEffect(() => startStudioPaths(), []);
  useEffect(() => startCloseGuard(), []);
  // Each open photo's work is kept as it changes: Home's Recent.
  useEffect(() => startWorkSync(), []);
  // The old photo history becomes works once, then Recent shows them.
  useEffect(() => {
    void migratePhotoHistory().then((made) => {
      if (made) void loadWorks();
    });
  }, []);
  // A recipe someone sent as a link joins this browser's recipes.
  useEffect(() => {
    const open = () => void importSharedRecipe(() => false);
    open();
    // Pasted into the address bar of an open tab: only the hash changes.
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);

  const activeId = usePhotoStore((s) => s.activeId);

  return (
    <div
      data-studio={activeId ? 'editor' : 'home'}
      className={cn(
        'relative flex h-dvh flex-col overflow-hidden bg-background text-foreground',
        className,
      )}
    >
      {panels().map((panel) =>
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
      {panels().map((panel) =>
        panel.overlay ? <panel.overlay key={panel.id} /> : null,
      )}
      <FeedbackDialog />
      <SettingsDialog />
      <LeaveDialog />
    </div>
  );
}
