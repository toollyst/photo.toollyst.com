'use client';

import {
  freeWhereItWas,
  layerFrame,
  type Photo,
  ToolForm,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { getTool } from '@photo/engine-tools';
import type { ReactNode } from 'react';

import { barTarget } from '../../../shared/lib/layer-bars';

/**
 * Every setting of what is selected: the step's whole form (`ToolForm`),
 * each change one edit, and its name. No form when nothing with settings
 * is selected.
 */
export function useSettingsForm(photo: Photo): {
  title: string;
  form: ReactNode;
} {
  const t = useT();
  const step = barTarget(photo) ?? null;
  const tool = step ? getTool(step.toolId) : undefined;
  return {
    title: tool ? t(tool.name) : t('All settings'),
    form:
      step && tool ? (
        <ToolForm
          tool={tool}
          request={step}
          idPrefix={`all-${step.id}`}
          onChange={(values) => {
            const now = usePhotoStore.getState().photos[photo.id];
            if (!now) return;
            usePhotoStore
              .getState()
              .updateStepValues(
                photo.id,
                step.id,
                freeWhereItWas(step, values, layerFrame(now)),
              );
          }}
        />
      ) : null,
  };
}
