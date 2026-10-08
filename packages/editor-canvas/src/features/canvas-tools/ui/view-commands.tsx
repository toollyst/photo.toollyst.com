'use client';

import {
  msg,
  type RunCommand,
  useAppViewStore,
  usePhotoStore,
  useT,
  type ZoomTo,
  zoomStage,
} from '@photo/editor';
import {
  CommandGroup,
  CommandItem,
  CommandShortcut,
} from '@photo/ui/components/command';
import { ScanIcon, SearchIcon, ZoomInIcon, ZoomOutIcon } from 'lucide-react';

const ZOOMS: [ZoomTo, string, string, React.ReactNode][] = [
  ['in', msg('Zoom in'), '⌘+', <ZoomInIcon key="in" />],
  ['out', msg('Zoom out'), '⌘−', <ZoomOutIcon key="out" />],
  ['fit', msg('Fit on screen'), '⌘0', <ScanIcon key="fit" />],
  [1, msg('Actual size (100%)'), '⌘1', <SearchIcon key="actual" />],
];

/** The canvas's zoom in ⌘K, for the photo open in Pro. */
export function ViewCommands({ run }: { run: RunCommand }) {
  const t = useT();
  const photoId = usePhotoStore((s) => s.activeId);
  const pro = useAppViewStore((s) => s.view) === 'pro';
  if (!photoId || !pro) return null;
  return (
    <CommandGroup heading={t('View')}>
      {ZOOMS.map(([to, label, key, icon]) => (
        <CommandItem
          key={String(to)}
          keywords={['zoom', 'magnify']}
          onSelect={run(() => zoomStage(photoId, to))}
        >
          {icon}
          {t(label)}
          <CommandShortcut>{key}</CommandShortcut>
        </CommandItem>
      ))}
    </CommandGroup>
  );
}
