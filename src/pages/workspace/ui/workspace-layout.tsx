'use client';

import { useEffect, useRef } from 'react';

import { usePhotoStore } from '@/src/entities/photo';
import { useCommandPaletteShortcut } from '@/src/features/command-palette';
import { FileDropArea, usePastePhotos } from '@/src/features/open-photo';
import {
  HistoryDialog,
  startHistorySync,
  useHistoryStore,
} from '@/src/features/photo-history';
import { FeedbackDialog } from '@/src/features/send-feedback';
import { useUndoRedoShortcuts } from '@/src/features/undo-redo';
import {
  useLayoutStore,
  useWorkspaceLayout,
} from '@/src/features/workspace-layout';
import { COMPACT_QUERY, matchesQuery } from '@/src/shared/lib/use-media-query';
import { cn } from '@/src/shared/lib/utils';
import { scrollAreaClass } from '@/src/shared/ui/panel';
import { Splitter } from '@/src/shared/ui/splitter';
import { AppHeader } from '@/src/widgets/app-header';
import { CommandPalette } from '@/src/widgets/command-palette';
import { EditorTabs } from '@/src/widgets/editor-tabs';
import { MobileNav } from '@/src/widgets/mobile-nav';
import { PhotoCanvas } from '@/src/widgets/photo-canvas';
import { PhotosPanel } from '@/src/widgets/photos-panel';
import { SettingsPanel } from '@/src/widgets/settings-panel';
import { StatusBar } from '@/src/widgets/status-bar';
import { StepsPanel } from '@/src/widgets/steps-panel';
import { ToolsPanel } from '@/src/widgets/tools-panel';

const isCompact = () => matchesQuery(COMPACT_QUERY);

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
 * The persistent workspace shell. Desktop shows every window; below `lg` the
 * bottom tabs show one view at a time. `children` is the route's own content,
 * shown on the Start tab.
 */
export function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  useWorkspaceLayout();
  usePastePhotos();
  useUndoRedoShortcuts();
  useCommandPaletteShortcut();
  useEffect(() => startHistorySync(), []);

  const layout = useLayoutStore();
  const { panes } = layout;
  const activeId = usePhotoStore((s) => s.activeId);
  const leftRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const left = panes.photos || panes.steps;
  const right = panes.tools || panes.settings;

  return (
    <div
      data-view={layout.mobileView}
      className="group/ws flex h-dvh flex-col overflow-hidden"
    >
      <AppHeader />

      <div className="flex min-h-0 flex-1">
        <div
          ref={leftRef}
          style={{ width: layout.leftWidth }}
          className={cn(
            'flex min-h-0 shrink-0 flex-col border-r bg-sidebar',
            'max-lg:hidden max-lg:w-full! max-lg:shrink max-lg:border-r-0 max-lg:group-data-[view=photos]/ws:flex',
            !left && 'lg:hidden',
          )}
        >
          <PhotosPanel
            className={cn(
              'max-lg:flex-1 max-lg:basis-0!',
              !panes.photos && 'lg:hidden',
            )}
            style={
              panes.steps
                ? { flexBasis: `${layout.photosRatio * 100}%` }
                : { flexGrow: 1 }
            }
          />
          {panes.photos && panes.steps ? (
            <Splitter
              orientation="horizontal"
              label="Resize photos and steps"
              className="max-lg:hidden"
              onResize={(delta) =>
                layout.resizeStack(
                  'left',
                  delta,
                  leftRef.current?.clientHeight ?? 0,
                )
              }
            />
          ) : null}
          <StepsPanel
            className={cn(
              'flex-1 max-lg:border-t',
              !panes.steps && 'lg:hidden',
            )}
            onSelect={() => {
              if (isCompact()) layout.setMobileView('canvas');
            }}
            onAddTool={() => {
              if (isCompact()) layout.setMobileView('tools');
              else layout.showPane('tools');
            }}
          />
        </div>
        {left ? (
          <Splitter
            orientation="vertical"
            label="Resize the left column"
            className="max-lg:hidden"
            onResize={(delta) => layout.resizeColumn('left', delta)}
          />
        ) : null}

        <main className="flex min-w-0 flex-1 flex-col bg-background max-lg:hidden max-lg:group-data-[view=canvas]/ws:flex">
          <EditorTabs />
          <FileDropArea label="Canvas" className="flex min-h-0 flex-1 flex-col">
            {activeId ? (
              <PhotoCanvas photoId={activeId} />
            ) : (
              <div className={cn('min-h-0 flex-1', scrollAreaClass)}>
                {children}
              </div>
            )}
          </FileDropArea>
        </main>

        {right ? (
          <Splitter
            orientation="vertical"
            label="Resize the right column"
            className="max-lg:hidden"
            onResize={(delta) => layout.resizeColumn('right', delta)}
          />
        ) : null}
        <div
          ref={rightRef}
          style={{ width: layout.rightWidth }}
          className={cn(
            'flex min-h-0 shrink-0 flex-col border-l bg-sidebar',
            'max-lg:hidden max-lg:w-full! max-lg:shrink max-lg:border-l-0 max-lg:group-data-[view=settings]/ws:flex max-lg:group-data-[view=tools]/ws:flex',
            !right && 'lg:hidden',
          )}
        >
          <ToolsPanel
            className={cn(
              'max-lg:hidden max-lg:flex-1 max-lg:basis-auto! max-lg:group-data-[view=tools]/ws:flex',
              !panes.tools && 'lg:hidden',
            )}
            style={
              panes.settings
                ? { flexBasis: `${layout.toolsRatio * 100}%` }
                : { flexGrow: 1 }
            }
            onToolAdded={() => {
              if (isCompact()) layout.setMobileView('settings');
            }}
          />
          {panes.tools && panes.settings ? (
            <Splitter
              orientation="horizontal"
              label="Resize tools and settings"
              className="max-lg:hidden"
              onResize={(delta) =>
                layout.resizeStack(
                  'right',
                  delta,
                  rightRef.current?.clientHeight ?? 0,
                )
              }
            />
          ) : null}
          <SettingsPanel
            className={cn(
              'flex-1 max-lg:hidden max-lg:group-data-[view=settings]/ws:flex',
              !panes.settings && 'lg:hidden',
            )}
          />
        </div>
      </div>

      <StatusBar />
      <MobileNav className="lg:hidden" />
      <HistoryDialog />
      <FeedbackDialog getAppDetails={appDetails} />
      <CommandPalette />
    </div>
  );
}
