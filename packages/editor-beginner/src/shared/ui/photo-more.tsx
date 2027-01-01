'use client';

import { ASSIGN_TOOL, artboardsOf } from '@photo/doc';
import {
  askMerge,
  askMergeAgain,
  askPages,
  askPaste,
  askPlay,
  changeTogether,
  copyEdits,
  copyShown,
  isRawPhoto,
  type KeyCommand,
  mergedOf,
  openAsLayers,
  PhoneSheet,
  pastePrevious,
  recordAction,
  useActionRecording,
  useHeldLayers,
  useIsPhone,
  useKeyLabels,
  usePhotoStore,
  useT,
  useTogether,
} from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  CircleDotIcon,
  ClipboardIcon,
  ClipboardPasteIcon,
  CopyIcon,
  EllipsisIcon,
  ImagesIcon,
  Layers2Icon,
  LayersPlusIcon,
  LayoutGridIcon,
  Link2Icon,
  ListVideoIcon,
  PaletteIcon,
  PrinterCheckIcon,
  PrinterIcon,
  RotateCwIcon,
  StarIcon,
} from 'lucide-react';
import { useState } from 'react';

import { showPhotoValues } from '../lib/photo-layers';
import { pasteHere } from '../model/copying';
import { EDITS_KEYS, PASTE_KEYS } from '../model/edits-keys';
import { pickFavorites } from '../model/favorites';
import { openForm } from '../model/stage/opened-view';
import { togglePrint, usePrint } from '../model/stage/print';
import { BarTile } from './glass';
import { SheetRow } from './more-menu';

/**
 * The ⋯ of the photo itself, nothing on it selected: its edits copied, put
 * on it or on the others that are open, and whether what is done to one is
 * done to all. On a phone, in a sheet.
 */
export function PhotoMore({ photoId }: { photoId: string }) {
  const t = useT();
  const keyOf = useKeyLabels();
  const phone = useIsPhone();
  const tabs = usePhotoStore((s) => s.tabs);
  const together = useTogether();
  const recording = useActionRecording((s) => s.recording !== null);
  const printing = usePrint((s) => s.on);
  const held = useHeldLayers();
  const pages = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return !!photo && (artboardsOf(photo)?.boards.length ?? 0) > 1;
  });
  const [open, setOpen] = useState(false);
  const others = tabs.filter((id) => id !== photoId);
  const merged = mergedOf(photoId);
  const actions: {
    label: string;
    icon: typeof CopyIcon;
    command?: KeyCommand;
    run: () => void;
  }[] = [
    ...(held
      ? [
          {
            label:
              held.count === 1
                ? t('Paste the layer')
                : t('Paste {count} layers', { count: held.count }),
            icon: ClipboardIcon,
            run: () => void pasteHere(photoId),
          },
          ...(pages
            ? [
                {
                  label: t('Paste on every page'),
                  icon: ClipboardIcon,
                  run: () => void pasteHere(photoId, 'pages'),
                },
              ]
            : []),
        ]
      : []),
    {
      label: t('Copy all that shows'),
      icon: CopyIcon,
      command: PASTE_KEYS.shown,
      run: () => void copyShown(photoId),
    },
    {
      label: t('Copy edits'),
      icon: CopyIcon,
      command: EDITS_KEYS.copy,
      run: () => void copyEdits(photoId),
    },
    {
      label: t('Paste edits…'),
      icon: ClipboardPasteIcon,
      command: EDITS_KEYS.paste,
      run: () => askPaste([photoId]),
    },
    {
      label: t('Paste the edits of the photo before'),
      icon: ClipboardPasteIcon,
      command: EDITS_KEYS.previous,
      run: () => void pastePrevious(photoId),
    },
    ...(others.length
      ? [
          {
            label: t('Paste its edits on the others…'),
            icon: ImagesIcon,
            run: () =>
              void copyEdits(photoId, true).then(
                (copied) => copied && askPaste(others),
              ),
          },
        ]
      : []),
    {
      label: t('Play an action…'),
      icon: ListVideoIcon,
      run: () => askPlay([photoId]),
    },
    {
      label: t('Print, book, slideshow…'),
      icon: PrinterIcon,
      command: EDITS_KEYS.pages,
      run: () => askPages([photoId]),
    },
    ...(others.length
      ? [
          {
            label: t('Merge the open photos…'),
            icon: LayersPlusIcon,
            command: EDITS_KEYS.merge,
            run: () => askMerge(tabs),
          },
          {
            label: t('The open photos as layers of one'),
            icon: Layers2Icon,
            run: () => void openAsLayers(tabs),
          },
        ]
      : []),
    ...(others.length
      ? [
          {
            label: t('Collage of the open photos…'),
            icon: LayoutGridIcon,
            run: () => askPages(tabs, 'collage'),
          },
        ]
      : []),
    ...(merged
      ? [
          {
            label: t('Merge again…'),
            icon: RotateCwIcon,
            run: () => askMergeAgain(merged),
          },
        ]
      : []),
    ...(isRawPhoto(photoId)
      ? []
      : [
          {
            label: t('Color profile…'),
            icon: PaletteIcon,
            run: () => {
              showPhotoValues(photoId);
              openForm(photoId, ASSIGN_TOOL);
            },
          },
        ]),
    {
      label: t('Pick favorite values'),
      icon: StarIcon,
      run: () => {
        showPhotoValues(photoId);
        pickFavorites(true);
      },
    },
    // What is being recorded is ended over the photo.
    ...(recording
      ? []
      : [
          {
            label: t('Record an action'),
            icon: CircleDotIcon,
            run: () => void recordAction(photoId),
          },
        ]),
  ];
  const all = t('Change all open photos together');
  if (phone) {
    return (
      <>
        <BarTile
          label={t('More')}
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          icon={<EllipsisIcon className="size-4" />}
          className="pointer-coarse:size-11"
        />
        <PhoneSheet title={t('More')} open={open} onOpenChange={setOpen}>
          {actions.map(({ label, icon: Icon, run }) => (
            <SheetRow
              key={label}
              icon={<Icon />}
              label={label}
              onClick={() => {
                setOpen(false);
                run();
              }}
            />
          ))}
          {/* On a larger screen it is in the top bar. */}
          <SheetRow
            icon={<PrinterCheckIcon />}
            label={t('Print preview')}
            pressed={printing}
            onClick={() => {
              setOpen(false);
              togglePrint();
            }}
          />
          {others.length ? (
            <SheetRow
              icon={<Link2Icon />}
              label={all}
              pressed={together}
              onClick={() => {
                setOpen(false);
                changeTogether(!together);
              }}
            />
          ) : null}
        </PhoneSheet>
      </>
    );
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarTile
            label={t('More')}
            icon={<EllipsisIcon className="size-4" />}
            className="pointer-coarse:size-11"
          />
        }
      />
      <DropdownMenuContent align="end" className="w-max min-w-56">
        {actions.map(({ label, icon: Icon, command, run }) => (
          <DropdownMenuItem key={label} onClick={run}>
            <Icon />
            {label}
            {command ? (
              <DropdownMenuShortcut className="pl-4 pointer-coarse:hidden">
                {keyOf(command.id)}
              </DropdownMenuShortcut>
            ) : null}
          </DropdownMenuItem>
        ))}
        {others.length ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              checked={together}
              onCheckedChange={changeTogether}
            >
              <Link2Icon />
              {all}
            </DropdownMenuCheckboxItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
