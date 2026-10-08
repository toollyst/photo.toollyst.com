'use client';

import type { Lut } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { LoaderCircleIcon } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { useAppViewStore, ViewBootScript } from '../../../features/app-view';
import { useCommandPaletteShortcut } from '../../../features/command-palette';
import { downloadSvg } from '../../../features/download-image';
import { saveSample } from '../../../features/making';
import {
  FileDropArea,
  handleLutFiles,
  NewCanvasDialog,
  openNewCanvas,
  openPhotoFiles,
  usePastePhotos,
} from '../../../features/open-photo';
import {
  HistoryBootScript,
  HistoryDialog,
  startHistorySync,
  useHistoryStore,
} from '../../../features/photo-history';
import {
  applyQuickRecipe,
  importSharedRecipe,
  startQuickSync,
  toolRecipe,
} from '../../../features/presets';
import {
  ProposalBar,
  ProposalPreview,
  startProposalSync,
} from '../../../features/proposal';
import { RenamePhotoDialog } from '../../../features/rename-photo';
import { useSamplesStore } from '../../../features/samples';
import { FeedbackDialog } from '../../../features/send-feedback';
import { ShortcutsDialog } from '../../../features/shortcuts-help';
import { ThemeBootScript } from '../../../features/theme-toggle';
import { useUndoRedoShortcuts } from '../../../features/undo-redo';
import {
  LayoutBootScript,
  useLayoutStore,
  useWorkspaceLayout,
} from '../../../features/workspace-layout';
import { useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';
import { Place, panels } from '../../../shared/panels';
import { appMenu, opened } from '../../../shared/platform';
import { scrollAreaClass } from '../../../shared/ui/panel';
import { AppHeader } from '../../../widgets/app-header';
import { CommandPalette } from '../../../widgets/command-palette';
import { EditorTabs } from '../../../widgets/editor-tabs';
import { MobileNav } from '../../../widgets/mobile-nav';
import { StatusBar } from '../../../widgets/status-bar';
import { Splitter } from './splitter';

/** Extra lines for bug reports. Counts only, never names. */
const appDetails = () => {
  const { availability, mode } = useHistoryStore.getState();
  const { order, activeId, photos } = usePhotoStore.getState();
  return {
    History: `${mode} (browser storage ${availability})`,
    Photos: String(order.length),
    'Steps on open photo': activeId
      ? String(photos[activeId]?.steps.length ?? 0)
      : 'none open',
  };
};

/**
 * A dropped or pasted LUT goes on the photos: in Quick as the Apply LUT
 * recipe on every photo, in Pro as a step on the photo being edited.
 */
function putLut(lut: Lut) {
  const tool = getTool('apply-lut');
  if (!tool) return;
  if (useAppViewStore.getState().view === 'quick') {
    const recipe = toolRecipe(tool);
    applyQuickRecipe({
      ...recipe,
      steps: recipe.steps.map((step) => ({ ...step, values: { lut } })),
    });
    return;
  }
  const { activeId, photos, insertStep } = usePhotoStore.getState();
  const photo = activeId ? photos[activeId] : undefined;
  if (photo) insertStep(photo.id, tool.id, photo.steps.length, { lut });
}

/**
 * The ad, one on the page, in either of its places. The distribution decides
 * whether there is one (the web shows AdFit units, the desktop app none).
 */
export type WorkspaceAds = {
  workspace: React.ReactNode;
  quick: React.ReactNode;
};

/**
 * The persistent workspace shell. Desktop shows every window; below `lg` the
 * bottom tabs show one view at a time. `children` is the route's own content,
 * shown on the Start tab. The windows are the registered panels (shared/panels),
 * each in its place; the shell imports none of them.
 */
export function WorkspaceShell({
  children,
  ads = null,
}: {
  children: React.ReactNode;
  ads?: WorkspaceAds | null;
}) {
  useWorkspaceLayout();
  usePastePhotos();
  useUndoRedoShortcuts();
  useCommandPaletteShortcut();
  useEffect(() => startHistorySync(), []);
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
      }),
    [],
  );
  useEffect(() => startProposalSync(), []);
  // A recipe someone sent as a link joins this browser's recipes.
  useEffect(() => {
    const open = () =>
      void importSharedRecipe(
        () => useAppViewStore.getState().view === 'quick',
      );
    open();
    // Pasted into the address bar of an open tab: only the hash changes.
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);
  useEffect(() => {
    useAppViewStore.getState().load();
    return startQuickSync(() => useAppViewStore.getState().view === 'quick');
  }, []);

  const layout = useLayoutStore();
  const activeId = usePhotoStore((s) => s.activeId);
  const view = useAppViewStore((s) => s.view);
  // One ad on the page: under Quick's settings while a photo is open there,
  // at the bottom of the main area otherwise.
  const adInPanel = view === 'quick' && !!activeId;
  const samples = useSamplesStore((s) => s.open);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const t = useT();

  // Sizes and hidden windows come from CSS variables and <html data-ws-hide>
  // (see workspace-layout), so the saved layout shows from the first paint.
  return (
    <div
      data-view={layout.mobileView}
      className="group/ws relative flex h-dvh flex-col overflow-hidden"
    >
      <ViewBootScript />
      <LayoutBootScript />
      <HistoryBootScript />
      <ThemeBootScript />
      {panels().map((panel) =>
        panel.boot ? <panel.boot key={panel.id} /> : null,
      )}
      <AppHeader />

      <div className="ws-row flex min-h-0 flex-1">
        <div
          ref={leftRef}
          className={cn(
            'ws-left pro-only flex min-h-0 w-(--ws-left-width,300px) shrink-0 lg:max-w-120 lg:min-w-70 flex-col border-r bg-sidebar',
            'max-lg:hidden max-lg:w-full max-lg:shrink max-lg:border-r-0 max-lg:group-data-[view=photos]/ws:flex',
          )}
        >
          {/* On phones the photo list takes only its own height, so Layers gets the rest. */}
          <Place
            name="left-top"
            className="basis-[calc(var(--ws-photos-ratio,0.32)*100%)] max-lg:max-h-[40%] max-lg:flex-[0_1_auto]"
          />
          <Splitter
            orientation="horizontal"
            label={t('Resize photos and layers')}
            className="ws-left-stack max-lg:hidden"
            onResize={(delta) =>
              layout.resizeStack(
                'left',
                delta,
                leftRef.current?.clientHeight ?? 0,
              )
            }
          />
          <Place name="left-bottom" className="flex-1 max-lg:border-t" />
        </div>
        <Splitter
          orientation="vertical"
          label={t('Resize the left column')}
          className="ws-left-edge pro-only max-lg:hidden"
          onResize={(delta) => layout.resizeColumn('left', delta)}
        />

        <main className="ws-main flex min-w-0 flex-1 flex-col bg-background max-lg:hidden max-lg:group-data-[view=canvas]/ws:flex">
          <div className="pro-only contents">
            <EditorTabs />
          </div>
          <Place name="quick-nav" className="quick-only" />
          {activeId ? <ProposalBar photoId={activeId} /> : null}
          <FileDropArea
            label={t('Canvas')}
            className="flex min-h-0 flex-1 flex-col"
          >
            {activeId ? (
              <>
                <div className="pro-only contents">
                  <Place name="stage" photoId={activeId} />
                </div>
                <Place
                  name="quick-stage"
                  photoId={activeId}
                  className="quick-only ws-quick-stage"
                />
                <Place
                  name="quick-strip"
                  photoId={activeId}
                  className="quick-only"
                />
                {/* Over the stage in both views, while an agent's changes wait. */}
                <ProposalPreview photoId={activeId} />
              </>
            ) : (
              <>
                {/* Shown instead of the start page while a saved workspace with an open photo loads. */}
                <div
                  role="status"
                  className="ws-canvas-restoring flex-1 flex-col items-center justify-center gap-2 bg-checkerboard text-sm text-muted-foreground"
                >
                  <LoaderCircleIcon className="size-5 animate-spin" />
                  {t('Restoring your workspace…')}
                </div>
                <div
                  className={cn(
                    'ws-start-content min-h-0 flex-1',
                    scrollAreaClass,
                  )}
                >
                  {samples ? (
                    <Place name="start" quick={view === 'quick'} />
                  ) : (
                    children
                  )}
                </div>
              </>
            )}
          </FileDropArea>
          {/* Outside the tab content, so it stays put across Start and every photo. */}
          {ads && !adInPanel ? (
            <div className="shrink-0 border-t bg-sidebar px-3 py-2">
              {ads.workspace}
            </div>
          ) : null}
        </main>

        <Splitter
          orientation="vertical"
          label={t('Resize the right column')}
          className="ws-right-edge pro-only max-lg:hidden"
          onResize={(delta) => layout.resizeColumn('right', delta)}
        />
        <div
          ref={rightRef}
          className={cn(
            'ws-right pro-only flex min-h-0 w-(--ws-right-width,300px) shrink-0 lg:max-w-120 lg:min-w-70 flex-col border-l bg-sidebar',
            'max-lg:hidden max-lg:w-full max-lg:shrink max-lg:border-l-0 max-lg:group-data-[view=settings]/ws:flex max-lg:group-data-[view=tools]/ws:flex',
          )}
        >
          <Place
            name="right-top"
            className="basis-[calc(var(--ws-tools-ratio,0.44)*100%)] max-lg:hidden max-lg:flex-1 max-lg:basis-auto max-lg:group-data-[view=tools]/ws:flex"
          />
          <Splitter
            orientation="horizontal"
            label={t('Resize tools and settings')}
            className="ws-right-stack max-lg:hidden"
            onResize={(delta) =>
              layout.resizeStack(
                'right',
                delta,
                rightRef.current?.clientHeight ?? 0,
              )
            }
          />
          <Place
            name="right-bottom"
            className="flex-1 max-lg:hidden max-lg:group-data-[view=settings]/ws:flex"
          />
        </div>
        {activeId ? (
          <Place
            name="quick-panel"
            photoId={activeId}
            ad={ads && adInPanel ? ads.quick : null}
            className="quick-only w-86 shrink-0 border-l max-lg:w-full max-lg:border-t max-lg:border-l-0"
          />
        ) : null}
      </div>

      <div className="pro-only contents">
        <StatusBar />
        <MobileNav className="lg:hidden" />
      </div>
      <HistoryDialog />
      <NewCanvasDialog />
      <RenamePhotoDialog />
      <FeedbackDialog getAppDetails={appDetails} />
      <ShortcutsDialog />
      <CommandPalette />
      {panels().map((panel) =>
        panel.overlay ? <panel.overlay key={panel.id} /> : null,
      )}
    </div>
  );
}
