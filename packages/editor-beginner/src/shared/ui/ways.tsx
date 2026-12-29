'use client';

import { useT } from '@photo/editor';
import { type LucideIcon, SlidersHorizontalIcon } from 'lucide-react';

import { openOptions } from '../model/column';
import { BarChip, BarTile } from './glass';

/** One of the ways a tool works: its name, and what it does in a sentence. */
export type WayOf<W> = { way: W; name: string; icon: LucideIcon; says: string };

/** The ways of a tool side by side. */
export function Ways<W extends string>({
  ways,
  now,
  onPick,
}: {
  ways: readonly WayOf<W>[];
  now: W;
  onPick: (way: W) => void;
}) {
  const t = useT();
  return ways.map(({ way, name, icon: Icon }) => (
    <BarChip
      key={way}
      data-way={way}
      pressed={way === now}
      onClick={() => onPick(way)}
      className="shrink-0"
    >
      <Icon className="size-4" />
      {t(name)}
    </BarChip>
  ));
}

/** What the way in hand does. */
export const Says = ({ children }: { children: string }) => (
  <p className="m-0 min-w-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
    {children}
  </p>
);

/** The rest of a tool's options, from a phone's row. */
export const OptionsTile = ({ photoId }: { photoId: string }) => {
  const t = useT();
  return (
    <BarTile
      label={t('Options')}
      onClick={() => openOptions(photoId)}
      icon={<SlidersHorizontalIcon className="size-4" />}
      className="shrink-0 pointer-coarse:size-11"
    />
  );
};
