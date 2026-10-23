'use client';

import type { Step } from '@photo/doc';
import {
  cn,
  freeWhereItWas,
  KnobForm,
  layerFrame,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { getLayerSpec, type Knobs, layerKindOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import { GLASS } from '../../../shared/ui/glass';
import { MoreMenu } from '../../../shared/ui/more-menu';

/**
 * The bar for any other layer (an adjustment, an effect): the layer's own
 * settings and the ⋯ menu. How it mixes (opacity, blend, mask) is in All
 * settings.
 */
function EffectBar({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const tool = getTool(step.toolId);
  if (!tool) return null;
  const kind = layerKindOf(step.toolId);
  const own = kind ? getLayerSpec(kind)?.props : undefined;
  const knobs: Knobs = Object.fromEntries(
    Object.keys(own ?? tool.fields).map((key) => [key, {}]),
  );
  const Icon = tool.icon;
  return (
    <section
      aria-label={t(tool.name)}
      className={cn(
        GLASS,
        'flex w-80 flex-col gap-3 rounded-xl p-3 text-foreground',
      )}
    >
      <header className="flex items-center gap-2">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <h2 className="min-w-0 flex-1 text-(length:--text-ui) font-medium whitespace-nowrap">
          {t(tool.name)}
        </h2>
        <MoreMenu photo={photo} step={step} />
      </header>
      <div className="max-h-72 overflow-y-auto px-1 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
        <KnobForm
          steps={[{ id: step.id, request: step, knobs }]}
          onChange={(_, changes) => {
            const now = usePhotoStore.getState().photos[photo.id];
            const current = now?.steps.find((each) => each.id === step.id);
            if (!now || !current) return;
            usePhotoStore
              .getState()
              .updateStepValues(
                photo.id,
                step.id,
                freeWhereItWas(
                  current,
                  { ...current.values, ...changes },
                  layerFrame(now),
                ),
              );
          }}
        />
      </div>
    </section>
  );
}

/**
 * The bar for anything no other bar takes: goes last. An effect works on
 * the whole photo, so its settings rise over the dock and leave the photo clear.
 */
export const effectBar = defineLayerBar({
  id: 'effect',
  at: 'dock',
  when: (step) => !!step,
  Bar: ({ photo, step }) =>
    step ? <EffectBar photo={photo} step={step} /> : null,
});
