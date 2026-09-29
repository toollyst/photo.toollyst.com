'use client';

import { listedTools, presets } from '@photo/tools';
import {
  BookmarkIcon,
  BugIcon,
  DatabaseIcon,
  DownloadIcon,
  HomeIcon,
  ImagePlusIcon,
  LayoutPanelLeftIcon,
  LightbulbIcon,
  MonitorIcon,
  MoonIcon,
  Redo2Icon,
  RotateCcwIcon,
  SunIcon,
  Undo2Icon,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { insertionIndex, outputOf, usePhotoStore } from '@/src/entities/photo';
import { useCommandPaletteStore } from '@/src/features/command-palette';
import { downloadImage } from '@/src/features/download-image';
import { openPhotosFromPicker } from '@/src/features/open-photo';
import { useHistoryStore } from '@/src/features/photo-history';
import { applyPreset, usePresetStore } from '@/src/features/presets';
import { useFeedbackStore } from '@/src/features/send-feedback';
import { PANES, useLayoutStore } from '@/src/features/workspace-layout';
import { stripExtension } from '@/src/shared/lib/format';
import { COMPACT_QUERY, matchesQuery } from '@/src/shared/lib/use-media-query';
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from '@/src/shared/ui/shadcn/command';
import { toast } from '@/src/shared/ui/shadcn/toast';

/** ⌘K: tools, photo actions, windows, history and theme in one place. */
export function CommandPalette() {
  const { open, setOpen } = useCommandPaletteStore();
  const photo = usePhotoStore((s) =>
    s.activeId ? s.photos[s.activeId] : undefined,
  );
  const results = usePhotoStore((s) =>
    s.activeId ? s.results[s.activeId] : undefined,
  );
  const undoLabel = usePhotoStore((s) =>
    s.activeId ? s.undoStack[s.activeId]?.at(-1)?.label : undefined,
  );
  const redoLabel = usePhotoStore((s) =>
    s.activeId ? s.redoStack[s.activeId]?.at(-1)?.label : undefined,
  );
  const panes = useLayoutStore((s) => s.panes);
  const userPresets = usePresetStore((s) => s.userPresets);
  const history = useHistoryStore();
  const { setTheme } = useTheme();

  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  const addTool = (toolId: string) => {
    if (!photo) {
      toast.add({
        title: 'Open a photo first',
        description: 'Tools are added to the photo you have open.',
      });
      return;
    }
    usePhotoStore
      .getState()
      .insertStep(photo.id, toolId, insertionIndex(photo));
    if (matchesQuery(COMPACT_QUERY))
      useLayoutStore.getState().setMobileView('settings');
  };

  const historyReady =
    history.availability === 'available' &&
    (history.mode === 'on' || history.mode === 'off');

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title="Search tools and commands"
    >
      <Command>
        <CommandInput placeholder="Search tools and commands" />
        <CommandList className="max-h-96">
          <CommandEmpty>No matches.</CommandEmpty>

          {listedTools.length ? (
            <CommandGroup heading="Tools">
              {listedTools.map((tool) => (
                <CommandItem
                  key={tool.id}
                  value={`${tool.name} ${tool.category} ${tool.slug} ${tool.keywords?.join(' ') ?? ''}`}
                  onSelect={run(() => addTool(tool.id))}
                >
                  <tool.icon />
                  {photo ? `Add ${tool.name}` : tool.name}
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}

          <CommandGroup heading="Presets">
            {[...userPresets, ...presets].map((preset) => (
              <CommandItem
                key={preset.id}
                value={`preset ${preset.name}`}
                onSelect={run(() => applyPreset(preset))}
              >
                {'icon' in preset ? <preset.icon /> : <BookmarkIcon />}
                {photo ? `Apply ${preset.name}` : preset.name}
              </CommandItem>
            ))}
          </CommandGroup>

          <CommandGroup heading="Photo">
            <CommandItem onSelect={run(() => void openPhotosFromPicker())}>
              <ImagePlusIcon />
              Open photo…
            </CommandItem>
            {photo && undoLabel ? (
              <CommandItem
                onSelect={run(() => usePhotoStore.getState().undo(photo.id))}
              >
                <Undo2Icon />
                Undo {undoLabel}
                <CommandShortcut>⌘Z</CommandShortcut>
              </CommandItem>
            ) : null}
            {photo && redoLabel ? (
              <CommandItem
                onSelect={run(() => usePhotoStore.getState().redo(photo.id))}
              >
                <Redo2Icon />
                Redo {redoLabel}
                <CommandShortcut>⇧⌘Z</CommandShortcut>
              </CommandItem>
            ) : null}
            {photo ? (
              <CommandItem
                onSelect={run(() =>
                  downloadImage(
                    outputOf(photo, results),
                    `${stripExtension(photo.name)}-output`,
                  ),
                )}
              >
                <DownloadIcon />
                Download output
              </CommandItem>
            ) : null}
            <CommandItem
              onSelect={run(() => usePhotoStore.getState().showStart())}
            >
              <HomeIcon />
              Go to Start
            </CommandItem>
          </CommandGroup>

          <CommandSeparator />
          <CommandGroup heading="Windows">
            {PANES.map((pane) => (
              <CommandItem
                key={pane.id}
                onSelect={run(() =>
                  useLayoutStore.getState().togglePane(pane.id),
                )}
              >
                <LayoutPanelLeftIcon />
                {panes[pane.id] ? 'Hide' : 'Show'} {pane.label}
                <CommandShortcut>{pane.shortcut}</CommandShortcut>
              </CommandItem>
            ))}
            <CommandItem
              onSelect={run(() => useLayoutStore.getState().reset())}
            >
              <RotateCcwIcon />
              Reset layout
            </CommandItem>
          </CommandGroup>

          {historyReady ? (
            <CommandGroup heading="History">
              <CommandItem
                onSelect={run(() =>
                  history.openDialog(
                    history.mode === 'on' ? 'disable' : 'enable',
                  ),
                )}
              >
                <DatabaseIcon />
                {history.mode === 'on'
                  ? 'Turn off history…'
                  : 'Turn on history…'}
              </CommandItem>
            </CommandGroup>
          ) : null}

          <CommandGroup heading="Feedback">
            <CommandItem
              onSelect={run(() =>
                useFeedbackStore.getState().openFeedback('idea'),
              )}
            >
              <LightbulbIcon />
              Suggest a feature…
            </CommandItem>
            <CommandItem
              onSelect={run(() =>
                useFeedbackStore.getState().openFeedback('bug'),
              )}
            >
              <BugIcon />
              Report a bug…
            </CommandItem>
          </CommandGroup>

          <CommandGroup heading="Theme">
            <CommandItem onSelect={run(() => setTheme('light'))}>
              <SunIcon />
              Light
            </CommandItem>
            <CommandItem onSelect={run(() => setTheme('dark'))}>
              <MoonIcon />
              Dark
            </CommandItem>
            <CommandItem onSelect={run(() => setTheme('system'))}>
              <MonitorIcon />
              System
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
