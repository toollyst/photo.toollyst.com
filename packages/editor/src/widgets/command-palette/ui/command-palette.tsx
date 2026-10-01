'use client';

import { type AnyTool, TOOL_CATEGORIES } from '@photo/engine';
import {
  type LayerChoice,
  layerMenu,
  layerPresets,
  listedTools,
  presets,
} from '@photo/engine-tools';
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
import { toast } from '@photo/ui/components/toast';
import { defaultFilter } from 'cmdk';
import {
  BookmarkIcon,
  BugIcon,
  CompassIcon,
  CopyIcon,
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
  Redo2Icon,
  RotateCcwIcon,
  SunIcon,
  Undo2Icon,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect } from 'react';
import { insertionIndex, usePhotoStore } from '../../../entities/photo';
import { addLayer, addLayerPreset } from '../../../features/add-layer';
import { useAppViewStore } from '../../../features/app-view';
import { stepHandles } from '../../../features/canvas-handles';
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
import { openPhotosFromPicker } from '../../../features/open-photo';
import { useHistoryStore } from '../../../features/photo-history';
import { applyPreset, usePresetStore } from '../../../features/presets';
import { useFeedbackStore } from '../../../features/send-feedback';
import { useShortcutsHelp } from '../../../features/shortcuts-help';
import { useStarredStore } from '../../../features/starred';
import { PANES, useLayoutStore } from '../../../features/workspace-layout';
import {
  COMPACT_QUERY,
  matchesQuery,
} from '../../../shared/lib/use-media-query';

/** Tools in the order of the Tools window, so starred ones line up with its Starred section. */
const toolsInPanelOrder = TOOL_CATEGORIES.flatMap((category) =>
  listedTools.filter((tool) => tool.category === category.id),
);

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

/** ⌘K: tools, photo actions, windows, history and theme in one place. Starred tools and presets come first. */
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
  const userPresets = usePresetStore((s) => s.userPresets);
  const starredTools = useStarredStore((s) => s.tools);
  const starredPresets = useStarredStore((s) => s.presets);
  useEffect(() => {
    usePresetStore.getState().load();
    useStarredStore.getState().load();
  }, []);
  const history = useHistoryStore();
  const { setTheme } = useTheme();

  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  /** On phones, a new step opens on the canvas when it has a box to drag there. */
  const showNewStep = (stepId: string | null) => {
    if (!photo || !stepId || !matchesQuery(COMPACT_QUERY)) return;
    const step = usePhotoStore
      .getState()
      .photos[photo.id]?.steps.find((s) => s.id === stepId);
    useLayoutStore
      .getState()
      .setMobileView(
        step && stepHandles(step)?.type === 'transform' ? 'canvas' : 'settings',
      );
  };

  const addTool = (toolId: string) => {
    if (!photo) {
      toast.add({
        title: 'Open a photo first',
        description: 'Tools are added to the photo you have open.',
      });
      return;
    }
    showNewStep(
      usePhotoStore
        .getState()
        .insertStep(photo.id, toolId, insertionIndex(photo)),
    );
  };

  const addHandMade = (item: LayerChoice) => {
    if (!photo) {
      toast.add({
        title: 'Open a photo first',
        description: 'Layers are added to the photo you have open.',
      });
      return;
    }
    showNewStep(addLayer(photo, item));
  };

  const allPresets = [...userPresets, ...presets];
  // Starred ones show only in the Starred group, so a search never lists them twice.
  const starred = {
    tools: toolsInPanelOrder.filter((tool) => starredTools.includes(tool.id)),
    presets: allPresets.filter((preset) => starredPresets.includes(preset.id)),
  };
  const otherTools = listedTools.filter(
    (tool) => !starredTools.includes(tool.id),
  );
  const otherPresets = allPresets.filter(
    (preset) => !starredPresets.includes(preset.id),
  );

  const toolItem = (tool: AnyTool, keywords = '') => (
    <CommandItem
      key={tool.id}
      value={`${keywords}${tool.name} ${tool.category} ${tool.slug} ${tool.keywords?.join(' ') ?? ''}`}
      onSelect={run(() => addTool(tool.id))}
    >
      <tool.icon />
      {photo ? `Add ${tool.name}` : tool.name}
    </CommandItem>
  );

  const presetItem = (preset: (typeof allPresets)[number], keywords = '') => (
    <CommandItem
      key={preset.id}
      value={`${keywords}preset ${preset.name}`}
      onSelect={run(() => applyPreset(preset))}
    >
      {'icon' in preset ? <preset.icon /> : <BookmarkIcon />}
      {photo ? `Apply ${preset.name}` : preset.name}
    </CommandItem>
  );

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

          {starred.tools.length || starred.presets.length ? (
            <CommandGroup heading="Starred">
              {starred.tools.map((tool) => toolItem(tool, 'starred '))}
              {starred.presets.map((preset) => presetItem(preset, 'starred '))}
            </CommandGroup>
          ) : null}

          {otherTools.length ? (
            <CommandGroup heading="Tools">
              {otherTools.map((tool) => toolItem(tool))}
            </CommandGroup>
          ) : null}

          <CommandGroup heading="Elements">
            {layerMenu.flatMap((group, i) =>
              group.items.map((item) => (
                <CommandItem
                  key={item.id}
                  // Submenu names help ("shape", "effect"); the top group's doesn't.
                  value={`${item.name} layer${i ? ` ${group.label}` : ''}`}
                  onSelect={run(() => addHandMade(item))}
                >
                  <item.icon />
                  {photo ? `Add ${item.name} layer` : `${item.name} layer`}
                </CommandItem>
              )),
            )}
          </CommandGroup>

          <CommandGroup heading="Ready-made layers">
            {layerPresets.map((preset) => (
              <CommandItem
                key={preset.id}
                value={`${preset.name} ready-made layer`}
                onSelect={run(() => {
                  if (!photo) {
                    toast.add({
                      title: 'Open a photo first',
                      description:
                        'Layers are added to the photo you have open.',
                    });
                    return;
                  }
                  addLayerPreset(photo, preset);
                })}
              >
                <preset.icon />
                {photo ? `Add ${preset.name}` : preset.name}
              </CommandItem>
            ))}
          </CommandGroup>

          {otherPresets.length ? (
            <CommandGroup heading="Recipes">
              {otherPresets.map((preset) => presetItem(preset))}
            </CommandGroup>
          ) : null}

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
