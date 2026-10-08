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
import {
  BugIcon,
  CompassIcon,
  CopyIcon,
  CopyPlusIcon,
  DatabaseIcon,
  DownloadIcon,
  FileCodeIcon,
  FolderArchiveIcon,
  HomeIcon,
  ImagePlusIcon,
  KeyboardIcon,
  LanguagesIcon,
  LayoutPanelLeftIcon,
  LightbulbIcon,
  MonitorIcon,
  MoonIcon,
  PencilIcon,
  Redo2Icon,
  RotateCcwIcon,
  SplineIcon,
  SquarePlusIcon,
  SunIcon,
  Undo2Icon,
} from 'lucide-react';
import { useTheme } from 'next-themes';
import { useEffect } from 'react';
import {
  drawsVectors,
  duplicatePhoto,
  usePhotoStore,
} from '../../../entities/photo';
import { useAppViewStore } from '../../../features/app-view';
import {
  COMBINE_OPS,
  combinableCount,
  combineShapes,
  convertSelectedToPath,
  selectedShape,
} from '../../../features/combine-shapes';
import { useCommandPaletteStore } from '../../../features/command-palette';
import {
  downloadAllPhotos,
  downloadOutput,
  downloadSvg,
} from '../../../features/download-image';
import {
  copyStepsToAll,
  LAYER_KEYS,
  type LayerAction,
  runLayerAction,
  usePicked,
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
import { hostLocales } from '../../../shared/host';
import {
  LOCALE_NAMES,
  localePath,
  msg,
  splitLocalePath,
  useLocale,
  useT,
} from '../../../shared/i18n';
import { everyWord } from '../../../shared/lib/command-filter';
import { panels, type RunCommand, windowPanels } from '../../../shared/panels';

/**
 * Every typed word must appear in an item, then the best matches come first.
 * Loose letter-by-letter matching alone let "hide tools" pick a tool whose
 * keywords happen to hold those letters in order.
 */

/** Layer actions offered for the selection, with their keys. */
const LAYER_COMMANDS: [LayerAction, string][] = [
  ['duplicate', msg('Duplicate')],
  ['group', msg('Put on a layer of its own')],
  ['ungroup', msg('Ungroup')],
  ['up', msg('Move up')],
  ['down', msg('Move down')],
  ['lock', msg('Lock or unlock')],
  ['delete', msg('Delete')],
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
  const picked = usePicked((s) =>
    photo && s.photoId === photo.id && s.ids.length > 1 ? s.ids : null,
  );
  // Two or more shapes picked in Layers combine into one.
  const combining = photo && picked && combinableCount(photo, picked) > 1;
  const panes = useLayoutStore((s) => s.panes);
  // Saved recipes are read once here, so they are in ⌘K before any window lists them.
  useEffect(() => usePresetStore.getState().load(), []);
  const history = useHistoryStore();
  const { setTheme } = useTheme();
  const t = useT();
  const locale = useLocale();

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
      title={t('Search tools and commands')}
    >
      <Command filter={everyWord}>
        <CommandInput placeholder={t('Search tools and commands')} />
        <CommandList className="max-h-96">
          <CommandEmpty>{t('No matches.')}</CommandEmpty>

          {panels().map((panel) =>
            panel.commands ? <panel.commands key={panel.id} run={run} /> : null,
          )}

          {photo &&
          (photo.selection.kind === 'step' ||
            photo.selection.kind === 'group') ? (
            <CommandGroup heading={t('Layer')}>
              {LAYER_COMMANDS.map(([action, label]) => (
                <CommandItem
                  key={action}
                  value={t('{label} layer', { label: t(label) })}
                  onSelect={run(() => runLayerAction(photo.id, action))}
                >
                  {t(label)}
                  <CommandShortcut>{LAYER_KEYS[action]}</CommandShortcut>
                </CommandItem>
              ))}
              {selectedShape(photo) && !picked ? (
                <CommandItem
                  keywords={['vector', 'outline', 'pen', '패스', '경로']}
                  onSelect={run(() => convertSelectedToPath(photo.id))}
                >
                  <SplineIcon />
                  {t('Convert to path')}
                </CommandItem>
              ) : null}
              {combining
                ? COMBINE_OPS.map(({ op, command, icon: Icon }) => (
                    <CommandItem
                      key={op}
                      keywords={['combine', 'pathfinder', 'boolean', '합치기']}
                      onSelect={run(
                        () => void combineShapes(photo.id, picked, op),
                      )}
                    >
                      <Icon />
                      {t(command)}
                    </CommandItem>
                  ))
                : null}
            </CommandGroup>
          ) : null}

          <CommandGroup heading={t('Photo')}>
            <CommandItem onSelect={run(() => void openPhotosFromPicker())}>
              <ImagePlusIcon />
              {t('Open photo…')}
            </CommandItem>
            <CommandItem
              keywords={[
                'blank',
                'empty',
                'new',
                'artboard',
                'document',
                '빈',
                '문서',
              ]}
              onSelect={run(openNewCanvas)}
            >
              <SquarePlusIcon />
              {t('New canvas…')}
            </CommandItem>
            {photo && undoLabel ? (
              <CommandItem
                onSelect={run(() => usePhotoStore.getState().undo(photo.id))}
              >
                <Undo2Icon />
                {t('Undo {label}', { label: t(undoLabel) })}
                <CommandShortcut>⌘Z</CommandShortcut>
              </CommandItem>
            ) : null}
            {photo && redoLabel ? (
              <CommandItem
                onSelect={run(() => usePhotoStore.getState().redo(photo.id))}
              >
                <Redo2Icon />
                {t('Redo {label}', { label: t(redoLabel) })}
                <CommandShortcut>⇧⌘Z</CommandShortcut>
              </CommandItem>
            ) : null}
            {photo ? (
              <CommandItem
                keywords={['copy', 'clone', '복사']}
                onSelect={run(() => void duplicatePhoto(photo.id))}
              >
                <CopyPlusIcon />
                {t('Duplicate photo')}
              </CommandItem>
            ) : null}
            {photo ? (
              <CommandItem
                keywords={['name', 'title', '제목']}
                onSelect={run(() => renamePhoto(photo.id))}
              >
                <PencilIcon />
                {t('Rename photo…')}
              </CommandItem>
            ) : null}
            {photo ? (
              <CommandItem onSelect={run(() => void downloadOutput(photo.id))}>
                <DownloadIcon />
                {t('Download output')}
              </CommandItem>
            ) : null}
            {photo && drawsVectors(photo) ? (
              <CommandItem
                keywords={['svg', 'vector', 'export', '벡터']}
                onSelect={run(() => void downloadSvg(photo.id))}
              >
                <FileCodeIcon />
                {t('Download as SVG')}
              </CommandItem>
            ) : null}
            {photo?.steps.length && photoCount > 1 ? (
              <CommandItem
                value={t('use these layers on all photos copy batch steps')}
                onSelect={run(() => copyStepsToAll(photo))}
              >
                <CopyIcon />
                {t('Use these layers on all photos')}
              </CommandItem>
            ) : null}
            {photoCount > 1 ? (
              <CommandItem
                value={t('download all photos zip batch')}
                onSelect={run(() => void downloadAllPhotos())}
              >
                <FolderArchiveIcon />
                {t('Download all photos (ZIP)')}
              </CommandItem>
            ) : null}
            <CommandItem
              onSelect={run(() => usePhotoStore.getState().showStart())}
            >
              <HomeIcon />
              {t('Go to Start')}
            </CommandItem>
          </CommandGroup>

          <CommandSeparator />
          <CommandGroup heading={t('Windows')}>
            {windowPanels().map((pane) => (
              <CommandItem
                key={pane.id}
                onSelect={run(() =>
                  useLayoutStore.getState().togglePane(pane.id),
                )}
              >
                <LayoutPanelLeftIcon />
                {isPaneShown(panes, pane.id)
                  ? t('Hide {name}', { name: t(pane.title) })
                  : t('Show {name}', { name: t(pane.title) })}
                <CommandShortcut>{pane.shortcut}</CommandShortcut>
              </CommandItem>
            ))}
            <CommandItem
              onSelect={run(() => useLayoutStore.getState().reset())}
            >
              <RotateCcwIcon />
              {t('Reset layout')}
            </CommandItem>
          </CommandGroup>

          {historyReady ? (
            <CommandGroup heading={t('History')}>
              <CommandItem
                onSelect={run(() =>
                  history.openDialog(
                    history.mode === 'on' ? 'disable' : 'enable',
                  ),
                )}
              >
                <DatabaseIcon />
                {history.mode === 'on'
                  ? t('Turn off history…')
                  : t('Turn on history…')}
              </CommandItem>
            </CommandGroup>
          ) : null}

          <CommandGroup heading={t('Help')}>
            <CommandItem
              value={t('take the tour guide help')}
              onSelect={run(() => {
                useAppViewStore.getState().setView('pro');
                startTour();
              })}
            >
              <CompassIcon />
              {t('Take the tour')}
            </CommandItem>
          </CommandGroup>

          <CommandGroup heading={t('Feedback')}>
            <CommandItem
              value={t('keyboard shortcuts keys help')}
              onSelect={run(() => useShortcutsHelp.getState().setOpen(true))}
            >
              <KeyboardIcon />
              {t('Keyboard shortcuts')}
              <CommandShortcut>?</CommandShortcut>
            </CommandItem>
            <CommandItem
              onSelect={run(() =>
                useFeedbackStore.getState().openFeedback('idea'),
              )}
            >
              <LightbulbIcon />
              {t('Suggest a feature…')}
            </CommandItem>
            <CommandItem
              onSelect={run(() =>
                useFeedbackStore.getState().openFeedback('bug'),
              )}
            >
              <BugIcon />
              {t('Report a bug…')}
            </CommandItem>
          </CommandGroup>

          <CommandGroup heading={t('Theme')}>
            <CommandItem onSelect={run(() => setTheme('light'))}>
              <SunIcon />
              {t('Light')}
            </CommandItem>
            <CommandItem onSelect={run(() => setTheme('dark'))}>
              <MoonIcon />
              {t('Dark')}
            </CommandItem>
            <CommandItem onSelect={run(() => setTheme('system'))}>
              <MonitorIcon />
              {t('System')}
            </CommandItem>
          </CommandGroup>

          {hostLocales().length > 1 ? (
            <CommandGroup heading={t('Language')}>
              {hostLocales()
                .filter((other) => other !== locale)
                .map((other) => (
                  <CommandItem
                    key={other}
                    keywords={[
                      'language',
                      'korean',
                      'english',
                      '언어',
                      '한국어',
                      '영어',
                    ]}
                    // Another language is another document: a full load.
                    onSelect={run(() =>
                      window.location.assign(
                        localePath(
                          other,
                          splitLocalePath(window.location.pathname).path,
                        ) + window.location.hash,
                      ),
                    )}
                  >
                    <LanguagesIcon />
                    {LOCALE_NAMES[other]}
                  </CommandItem>
                ))}
            </CommandGroup>
          ) : null}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
