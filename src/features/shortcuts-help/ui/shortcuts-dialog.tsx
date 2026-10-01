'use client';

import { useEffect } from 'react';
import { isModKey, isTypingTarget } from '@/src/shared/lib/keyboard';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/src/shared/ui/shadcn/dialog';
import { Kbd } from '@/src/shared/ui/shadcn/kbd';

import { useShortcutsHelp } from '../model/store';

/** Every key, as in Photoshop where it can be. Kept in step with the handlers. */
const GROUPS: { title: string; keys: [string, string][] }[] = [
  {
    title: 'General',
    keys: [
      ['⌘K', 'Search tools, recipes and commands'],
      ['⌘Z / ⇧⌘Z', 'Undo / redo'],
      ['⌘V', 'Paste a photo or a .cube LUT'],
      ['⌘B / ⌥⌘B', 'Hide or show the left / right windows'],
      ['?', 'These shortcuts'],
    ],
  },
  {
    title: 'Canvas tools (Pro)',
    keys: [
      ['V', 'Move and select'],
      ['T', 'Text: click to place'],
      ['B / E', 'Brush / eraser'],
      ['U', 'Rectangle, ellipse, line'],
      ['Esc', 'Back to Move'],
      ['⌘R', 'Rulers'],
    ],
  },
  {
    title: 'Layers (Pro)',
    keys: [
      ['⇧-click / ⌘-click', 'Pick several'],
      ['⌘G / ⇧⌘G', 'Group on a layer / ungroup'],
      ['⌘J', 'Duplicate'],
      ['⌫', 'Delete'],
      ['/', 'Lock or unlock'],
      ['⌘] / ⌘[', 'Move up / down'],
      ['⌥] / ⌥[', 'Select the layer above / below'],
      ['← ↑ → ↓', 'Nudge the selected box 1 px (⇧ 10 px)'],
    ],
  },
  {
    title: 'Quick',
    keys: [
      ['← / →', 'Next recipe in the reel'],
      ['Hold Compare', 'See the photo before'],
    ],
  },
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
          {GROUPS.map((group) => (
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
