'use client';

import { IconButton } from '@photo/ui-fields';
import { Settings2Icon } from 'lucide-react';
import type { ReactNode } from 'react';

import { useT } from '../i18n';
import { cn } from '../lib/utils';
import { openSettings } from './model';

/** Opens Settings: a quiet icon, beside Send feedback. */
export function SettingsButton({ className }: { className?: string }) {
  const t = useT();
  return (
    <IconButton
      className={className}
      label={t('Settings')}
      icon={<Settings2Icon />}
      onClick={() => openSettings()}
    />
  );
}

/** A group of a section's settings under a small heading. */
export function SettingsGroup({
  title,
  children,
  className,
}: {
  title: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn('flex flex-col gap-1.5', className)}
    >
      <h4 className="m-0 font-mono text-[11px] font-normal tracking-[0.08em] whitespace-nowrap text-faint uppercase">
        {title}
      </h4>
      {children}
    </section>
  );
}

/** A setting's row: a quiet surface, its parts in a line. */
export function SettingsRow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex min-h-11 items-center gap-3 rounded-[10px] bg-foreground/[0.03] px-3 py-1.5',
        className,
      )}
    >
      {children}
    </div>
  );
}

/** A short line under a group: what a setting means. */
export function SettingsNote({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 text-xs text-faint [overflow-wrap:anywhere]">
      {children}
    </p>
  );
}
