'use client';

import { Button } from '@photo/ui/components/button';
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerHeader,
  DrawerTitle,
} from '@photo/ui/components/drawer';
import type { ReactNode } from 'react';

import { useT } from '../i18n';
import { cn } from '../lib/utils';

/**
 * A sheet rising from the bottom of a phone, in place of what floats beside
 * the photo on a larger screen (a popover, a menu, a dialog): its name and
 * Done (or `close`, Cancel where nothing is done yet) on top, a swipe down
 * closes it too.
 */
export function PhoneSheet({
  title,
  head,
  open,
  onOpenChange,
  close,
  className,
  children,
}: {
  title: string;
  /** Shown where its name is, which is still read: tabs. */
  head?: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The word that closes it; Done when not given. */
  close?: string;
  className?: string;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <Drawer
      open={open}
      onOpenChange={(next) => onOpenChange(next)}
      showSwipeHandle
    >
      <DrawerContent className={cn('font-studio', className)}>
        <DrawerHeader className="flex-row items-center gap-2 pb-2 text-left">
          {head}
          <DrawerTitle
            className={cn(
              'flex-1 text-left whitespace-nowrap',
              head ? 'sr-only' : undefined,
            )}
          >
            {title}
          </DrawerTitle>
          <DrawerClose
            render={
              <Button variant="ghost" size="sm" className="-mr-2 h-9 px-3" />
            }
          >
            {close ?? t('Done')}
          </DrawerClose>
        </DrawerHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(16px,env(safe-area-inset-bottom))] scrollbar-none">
          {children}
        </div>
      </DrawerContent>
    </Drawer>
  );
}
