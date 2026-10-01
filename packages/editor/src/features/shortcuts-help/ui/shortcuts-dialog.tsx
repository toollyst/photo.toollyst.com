'use client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { Kbd } from '@photo/ui/components/kbd';
import { useEffect } from 'react';
import { isModKey, isTypingTarget } from '../../../shared/lib/keyboard';
import { panels, type ShortcutGroup } from '../../../shared/panels';

import { useShortcutsHelp } from '../model/store';

/** The keys that work everywhere. Each panel lists its own (its `shortcuts`). */
const GENERAL: ShortcutGroup = {
  title: 'General',
  keys: [
    ['⌘K', 'Search tools, recipes and commands'],
    ['⌘Z / ⇧⌘Z', 'Undo / redo'],
    ['⌘V', 'Paste a photo or a .cube LUT'],
    ['⌘B / ⌥⌘B', 'Hide or show the left / right windows'],
    ['?', 'These shortcuts'],
  ],
};

/** Every key, as in Photoshop where it can be. */
const groups = (): ShortcutGroup[] => [
  GENERAL,
  ...panels().flatMap((panel) => (panel.shortcuts ? [panel.shortcuts] : [])),
];

/** The list of keyboard shortcuts, opened with ? or from ⌘K. */
export function ShortcutsDialog() {
  const open = useShortcutsHelp((s) => s.open);
  const setOpen = useShortcutsHelp((s) => s.setOpen);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== '?' ||
        isModKey(event) ||
        isTypingTarget(event.target)
      ) {
        return;
      }
      event.preventDefault();
      useShortcutsHelp.getState().setOpen(true);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>
            On a Mac use ⌘ and ⌥; on Windows, Ctrl and Alt.
          </DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[60vh] grid-cols-1 gap-4 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
          {groups().map((group) => (
            <section key={group.title} aria-label={group.title}>
              <h3 className="mb-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {group.title}
              </h3>
              <dl className="grid grid-cols-1 gap-1">
                {group.keys.map(([key, what]) => (
                  <div
                    key={key}
                    className="flex min-w-0 items-center justify-between gap-3 text-sm"
                  >
                    <dt className="min-w-0 [overflow-wrap:anywhere]">{what}</dt>
                    <dd className="shrink-0">
                      <Kbd>{key}</Kbd>
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}
