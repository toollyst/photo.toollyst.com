'use client';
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
} from '@photo/ui/components/command';
import { defaultFilter } from 'cmdk';
import {
  BugIcon,
  CompassIcon,
  CopyIcon,
  CopyPlusIcon,
  DatabaseIcon,
  DownloadIcon,
  FolderArchiveIcon,
  HomeIcon,
  ImagePlusIcon,
  KeyboardIcon,
  LayoutPanelLeftIcon,
  LightbulbIcon,
  MonitorIcon,
  MoonIcon,
  PencilIcon,
  Redo2Icon,
  RotateCcwIcon,
  SquarePlusIcon,
  SunIcon,
  Undo2Icon,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect } from 'react';
import { duplicatePhoto, usePhotoStore } from '../../../entities/photo';
import { useAppViewStore } from '../../../features/app-view';
import { useCommandPaletteStore } from '../../../features/command-palette';
import {
  downloadAllPhotos,
  downloadOutput,
} from '../../../features/download-image';
import {
  copyStepsToAll,
  LAYER_KEYS,
  type LayerAction,
  runLayerAction,
} from '../../../features/edit-steps';
import { startTour } from '../../../features/guided-tour';
import {
  openNewCanvas,
  openPhotosFromPicker,
} from '../../../features/open-photo';
import { useHistoryStore } from '../../../features/photo-history';
import { usePresetStore } from '../../../features/presets';
import { renamePhoto } from '../../../features/rename-photo';
import { useFeedbackStore } from '../../../features/send-feedback';
import { useShortcutsHelp } from '../../../features/shortcuts-help';
import {
  isPaneShown,
  useLayoutStore,
} from '../../../features/workspace-layout';
import { panels, type RunCommand, windowPanels } from '../../../shared/panels';

/**
 * Every typed word must appear in an item, then the best matches come first.
 * Loose letter-by-letter matching alone let "hide tools" pick a tool whose
 * keywords happen to hold those letters in order.
 */
function filterItems(value: string, search: string, keywords?: string[]) {
  const text = `${value} ${keywords?.join(' ') ?? ''}`.toLowerCase();
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.every((word) => text.includes(word))) return 0;
  return defaultFilter(value, search, keywords);
}

/** Layer actions offered for the selection, with their keys. */
const LAYER_COMMANDS: [LayerAction, string][] = [
  ['duplicate', 'Duplicate'],
  ['group', 'Put on a layer of its own'],
  ['ungroup', 'Ungroup'],
  ['up', 'Move up'],
  ['down', 'Move down'],
  ['lock', 'Lock or unlock'],
  ['delete', 'Delete'],
];

/** ⌘K: what the panels add (tools, recipes), then photo actions, windows, history and theme. */
export function CommandPalette() {
  const { open, setOpen } = useCommandPaletteStore();
  const photo = usePhotoStore((s) =>
    s.activeId ? s.photos[s.activeId] : undefined,
  );
  const undoLabel = usePhotoStore((s) =>
    s.activeId ? s.undoStack[s.activeId]?.at(-1)?.label : undefined,
  );
  const redoLabel = usePhotoStore((s) =>
    s.activeId ? s.redoStack[s.activeId]?.at(-1)?.label : undefined,
  );
  const photoCount = usePhotoStore((s) => s.order.length);
  const panes = useLayoutStore((s) => s.panes);
  // Saved recipes are read once here, so they are in ⌘K before any window lists them.
  useEffect(() => usePresetStore.getState().load(), []);
  const history = useHistoryStore();
  const { setTheme } = useTheme();

  const run: RunCommand = (action) => () => {
    setOpen(false);
    action();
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
      <Command filter={filterItems}>
        <CommandInput placeholder="Search tools and commands" />
        <CommandList className="max-h-96">
          <CommandEmpty>No matches.</CommandEmpty>

          {panels().map((panel) =>
            panel.commands ? <panel.commands key={panel.id} run={run} /> : null,
          )}

          {photo &&
          (photo.selection.kind === 'step' ||
            photo.selection.kind === 'group') ? (
            <CommandGroup heading="Layer">
              {LAYER_COMMANDS.map(([action, label]) => (
                <CommandItem
                  key={action}
                  value={`${label} layer`}
                  onSelect={run(() => runLayerAction(photo.id, action))}
                >
                  {label}
                  <CommandShortcut>{LAYER_KEYS[action]}</CommandShortcut>
                </CommandItem>
              ))}
            </CommandGroup>
          ) : null}

          <CommandGroup heading="Photo">
            <CommandItem onSelect={run(() => void openPhotosFromPicker())}>
              <ImagePlusIcon />
              Open photo…
            </CommandItem>
            <CommandItem
              keywords={['blank', 'empty', 'new', 'artboard', 'document']}
              onSelect={run(openNewCanvas)}
            >
              <SquarePlusIcon />
              New canvas…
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
                keywords={['copy', 'clone']}
                onSelect={run(() => void duplicatePhoto(photo.id))}
              >
                <CopyPlusIcon />
                Duplicate photo
              </CommandItem>
            ) : null}
            {photo ? (
              <CommandItem
                keywords={['name', 'title']}
                onSelect={run(() => renamePhoto(photo.id))}
              >
                <PencilIcon />
                Rename photo…
              </CommandItem>
            ) : null}
            {photo ? (
              <CommandItem onSelect={run(() => void downloadOutput(photo.id))}>
                <DownloadIcon />
                Download output
              </CommandItem>
            ) : null}
            {photo?.steps.length && photoCount > 1 ? (
              <CommandItem
                value="use these layers on all photos copy batch steps"
                onSelect={run(() => copyStepsToAll(photo))}
              >
                <CopyIcon />
                Use these layers on all photos
              </CommandItem>
            ) : null}
            {photoCount > 1 ? (
              <CommandItem
                value="download all photos zip batch"
                onSelect={run(() => void downloadAllPhotos())}
              >
                <FolderArchiveIcon />
                Download all photos (ZIP)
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
            {windowPanels().map((pane) => (
              <CommandItem
                key={pane.id}
                onSelect={run(() =>
                  useLayoutStore.getState().togglePane(pane.id),
                )}
              >
                <LayoutPanelLeftIcon />
                {isPaneShown(panes, pane.id) ? 'Hide' : 'Show'} {pane.title}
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

          <CommandGroup heading="Help">
            <CommandItem
              value="take the tour guide help"
              onSelect={run(() => {
                useAppViewStore.getState().setView('pro');
                startTour();
              })}
            >
              <CompassIcon />
              Take the tour
            </CommandItem>
          </CommandGroup>

          <CommandGroup heading="Feedback">
            <CommandItem
              value="keyboard shortcuts keys help"
              onSelect={run(() => useShortcutsHelp.getState().setOpen(true))}
            >
              <KeyboardIcon />
              Keyboard shortcuts
              <CommandShortcut>?</CommandShortcut>
            </CommandItem>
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
