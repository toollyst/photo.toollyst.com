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
import { msg, useT } from '../../../shared/i18n';
import { isModKey, isTypingTarget } from '../../../shared/lib/keyboard';
import { panels, type ShortcutGroup } from '../../../shared/panels';

import { useShortcutsHelp } from '../model/store';

/** The keys that work everywhere. Each panel lists its own (its `shortcuts`). */
const GENERAL: ShortcutGroup = {
  title: msg('General'),
  keys: [
    ['⌘K', msg('Search tools, recipes and commands')],
    ['⌘Z / ⇧⌘Z', msg('Undo / redo')],
    ['⌘V', msg('Paste a photo or a .cube LUT')],
    ['⌘B / ⌥⌘B', msg('Hide or show the left / right windows')],
    ['?', msg('These shortcuts')],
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
  const t = useT();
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
          <DialogTitle>{t('Keyboard shortcuts')}</DialogTitle>
          <DialogDescription>
            {t('On a Mac use ⌘ and ⌥; on Windows, Ctrl and Alt.')}
          </DialogDescription>
        </DialogHeader>
        <div className="grid max-h-[60vh] grid-cols-1 gap-4 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
          {groups().map((group) => (
            <section key={group.title} aria-label={t(group.title)}>
              <h3 className="mb-1.5 text-[11px] font-semibold tracking-[0.08em] text-muted-foreground uppercase">
                {t(group.title)}
              </h3>
              <dl className="grid grid-cols-1 gap-1">
                {group.keys.map(([key, what]) => (
                  <div
                    key={key}
                    className="flex min-w-0 items-center justify-between gap-3 text-sm"
                  >
                    <dt className="min-w-0 [overflow-wrap:anywhere]">
                      {t(what)}
                    </dt>
                    <dd className="shrink-0">
                      <Kbd>{t(key)}</Kbd>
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
