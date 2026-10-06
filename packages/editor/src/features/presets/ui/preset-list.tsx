'use client';

import type { PresetDefinition } from '@photo/engine';
import { getTool, presets } from '@photo/engine-tools';
import { IconButton } from '@photo/ui-fields';
import { BookmarkIcon, LinkIcon } from 'lucide-react';
import { type ReactNode, useEffect } from 'react';
import { msg, type Translate, useT } from '../../../shared/i18n';
import { applyPreset } from '../lib/apply';
import { copyRecipeLink } from '../lib/share';
import { type UserPreset, usePresetStore } from '../model/store';

type Row = {
  id: string;
  name: string;
  description: string;
  icon: PresetDefinition['icon'];
  steps: PresetDefinition['steps'];
  user?: UserPreset;
};

const stepNames = (steps: Row['steps'], t: Translate) =>
  steps
    .map((step) => t(getTool(step.toolId)?.name ?? msg('Unavailable tool')))
    .join(' → ');

type PresetListProps = {
  onApplied?: () => void;
  /** Ids of presets pinned to the top, in list order. */
  pinned?: readonly string[];
  /** Extra control at the end of each row, such as a star. */
  action?: (row: { id: string; name: string }) => ReactNode;
};

function PresetRow({
  row,
  onApplied,
  action,
}: { row: Row } & Pick<PresetListProps, 'onApplied' | 'action'>) {
  const t = useT();
  return (
    <li className="group/row flex items-center rounded-xl transition-colors hover:bg-muted">
      <button
        type="button"
        title={`${t(row.description)}\n${stepNames(row.steps, t)}`}
        onClick={() => {
          if (applyPreset(row)) onApplied?.();
        }}
        className="flex min-h-8 min-w-0 flex-1 items-center gap-2.5 rounded-xl px-2.5 py-1 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <row.icon className="size-4 shrink-0" />
        {/* The steps are listed in the tooltip, so the name keeps the room. */}
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {t(row.name)}
          <span className="sr-only">
            {t(', {count} steps', { count: row.steps.length })}
          </span>
        </span>
      </button>
      {row.user ? (
        <IconButton
          size="icon-xs"
          label={t('Copy a link to {name}', { name: row.name })}
          icon={<LinkIcon />}
          onClick={() => void copyRecipeLink(row)}
        />
      ) : null}
      {action?.(row)}
    </li>
  );
}

/** Built-in and saved presets, pinned ones first. Click applies to the open photo. */
export function PresetList({
  onApplied,
  pinned = [],
  action,
}: PresetListProps) {
  const t = useT();
  const userPresets = usePresetStore((s) => s.userPresets);
  useEffect(() => usePresetStore.getState().load(), []);

  const all: Row[] = [
    ...userPresets.map((preset) => ({
      id: preset.id,
      name: preset.name,
      description: msg('Saved from your layers.'),
      icon: BookmarkIcon,
      steps: preset.steps,
      user: preset,
    })),
    ...presets,
  ];
  const isPinned = (row: Row) => pinned.includes(row.id);
  const rows = [
    ...all.filter(isPinned),
    ...all.filter((row) => !isPinned(row)),
  ];

  return (
    <section aria-label={t('Recipes')}>
      <ul className="grid grid-cols-1 gap-0.5">
        {rows.map((row) => (
          <PresetRow
            key={row.id}
            row={row}
            onApplied={onApplied}
            action={action}
          />
        ))}
      </ul>
    </section>
  );
}
