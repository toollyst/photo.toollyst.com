'use client';

import {
  cn,
  freeWhereItWas,
  KnobForm,
  layerFrame,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import type { Knobs } from '@photo/engine';
import type { Step } from '@photo/engine-director';
import { getTool } from '@photo/engine-tools';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import { GLASS } from '../../../shared/ui/glass';
import { MoreMenu } from '../../../shared/ui/more-menu';

/**
 * The bar for anything else (a tool, an effect): its pinned settings,
 * or every setting of a short form, as Quick shows them, and the ⋯ menu.
 */
export function ToolBar({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const tool = getTool(step.toolId);
  if (!tool) return null;
  const knobs: Knobs =
    step.knobs ??
    (tool.knobs as Knobs | undefined) ??
    Object.fromEntries(Object.keys(tool.fields).map((key) => [key, {}]));
  const Icon = tool.icon;
  return (
    <section
      aria-label={t(tool.name)}
      className={cn(
        GLASS,
        'flex w-80 flex-col gap-3 rounded-[14px] p-3 text-foreground',
      )}
    >
      <header className="flex items-center gap-2">
        <Icon className="size-4 shrink-0 text-muted-foreground" />
        <h2 className="min-w-0 flex-1 text-[13px] font-medium whitespace-nowrap">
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
 * The bar for anything no other bar takes: goes last. A tool works on the
 * whole photo, so its settings rise over the dock and leave the photo clear.
 */
export const toolBar = defineLayerBar({
  id: 'tool',
  at: 'dock',
  when: (step) => !!step,
  Bar: ({ photo, step }) =>
    step ? <ToolBar photo={photo} step={step} /> : null,
});
