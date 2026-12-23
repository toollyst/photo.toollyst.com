'use client';

import { type Photo, ToolForm, useT } from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import type { ReactNode } from 'react';

import { barTarget } from '../../../shared/lib/layer-bars';
import { useManyPicked } from '../../../shared/lib/use-many';

/**
 * Every setting of what is selected: the step's whole form (`ToolForm`),
 * its name, and `of`, whose settings they are: the key of what holds the
 * form, so another layer's opens at its top with nothing half typed. No
 * form when nothing with settings, or more than one thing, is selected.
 */
export function useSettingsForm(photo: Photo): {
  title: string;
  of?: string;
  form: ReactNode;
} {
  const t = useT();
  const many = useManyPicked(photo.id);
  const step = many ? null : (barTarget(photo) ?? null);
  const tool = step ? getTool(step.toolId) : undefined;
  return {
    title: tool ? t(tool.name) : t('All settings'),
    of: step?.id,
    form:
      step && tool ? (
        <ToolForm key={step.id} photo={photo} step={step} idPrefix="all" />
      ) : null,
  };
}
