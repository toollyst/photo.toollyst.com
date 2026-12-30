'use client';

import { cn, useT } from '@photo/editor';
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@photo/ui/components/tabs';
import type { ReactNode } from 'react';

import { type ColumnTab, showTab, useColumn } from '../model/column';

/** The photo's layers or its history, one at a time in one place: the column's top, a phone's sheet. */
export function StackTabs({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  const tab = useColumn((s) => s.tab);
  return (
    <Tabs
      value={tab}
      onValueChange={(next) => showTab(next as ColumnTab)}
      className={cn('min-h-0 gap-0', className)}
    >
      {children}
    </Tabs>
  );
}

// Beside an upright tablet's values the two buttons after them are whole too.
const TAB =
  'h-full flex-none rounded-md px-2 text-(length:--text-ui) font-normal data-active:font-normal pointer-coarse:px-3 pointer-coarse:@max-[15rem]/top:px-2';

/** The two names, `h-8` high, a finger's 44 px. */
export function StackTabsList({ className }: { className?: string }) {
  const t = useT();
  return (
    <TabsList
      variant="line"
      className={cn(
        'shrink-0 justify-start gap-0 px-1.5 py-0 group-data-horizontal/tabs:h-8 pointer-coarse:group-data-horizontal/tabs:h-11',
        '[&_[data-slot=tabs-trigger]]:after:inset-x-2! [&_[data-slot=tabs-trigger]]:after:bottom-0!',
        className,
      )}
    >
      <TabsTrigger value="layers" className={TAB}>
        {t('Layers')}
      </TabsTrigger>
      <TabsTrigger value="history" className={TAB}>
        {t('History')}
      </TabsTrigger>
    </TabsList>
  );
}

/** What is in each has the focus itself: the panel round it is no stop of its own. */
const PANEL = { tabIndex: -1, className: 'flex min-h-0 flex-col' } as const;

/** The layers stay as they were behind the history: where they are scrolled to, too. */
export function LayersPanel({ children }: { children: ReactNode }) {
  return (
    <TabsContent value="layers" keepMounted {...PANEL}>
      {children}
    </TabsContent>
  );
}

/** Not there until it is looked at: an edit is put into words only then. */
export function HistoryPanel({ children }: { children: ReactNode }) {
  return (
    <TabsContent value="history" {...PANEL}>
      {children}
    </TabsContent>
  );
}
