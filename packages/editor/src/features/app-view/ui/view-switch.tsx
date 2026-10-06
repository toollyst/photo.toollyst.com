'use client';

import { hostViews } from '../../../shared/host';
import { msg, useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

import type { AppView } from '../model/document';
import { useAppViewStore } from '../model/store';

const VIEWS: { id: AppView; label: string; hint: string }[] = [
  {
    id: 'quick',
    label: 'Quick',
    hint: msg('Pick a look, adjust a little, save'),
  },
  { id: 'pro', label: 'Pro', hint: msg('Every layer and setting') },
];

/**
 * Switches between Quick and Pro. The pressed look comes from <html
 * data-app-view> (app.css), so it is right from the first paint.
 */
export function ViewSwitch({ className }: { className?: string }) {
  const view = useAppViewStore((s) => s.view);
  const setView = useAppViewStore((s) => s.setView);
  const t = useT();
  // Nothing to switch between where the host offers one view.
  if (hostViews().length < 2) return null;
  return (
    <fieldset
      data-tour="view-switch"
      className={cn(
        'm-0 inline-flex min-w-0 shrink-0 gap-0.5 rounded-full border-0 bg-muted p-0.5',
        className,
      )}
    >
      <legend className="sr-only">{t('View')}</legend>
      {VIEWS.map((option) => (
        <button
          key={option.id}
          type="button"
          title={t(option.hint)}
          aria-pressed={view === option.id}
          data-view-option={option.id}
          onClick={() => setView(option.id)}
          className="view-option h-7 rounded-full px-3 text-[13px] font-semibold whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}
