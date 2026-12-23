'use client';

import type { Step } from '@photo/doc';
import { cn, type Photo, ToolForm, useT } from '@photo/editor';
import { getTool } from '@photo/engine-tools';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import { useManyPicked } from '../../../shared/lib/use-many';
import { useBeginner } from '../../../shared/model/beginner';
import { GLASS } from '../../../shared/ui/glass';
import { MoreMenu } from '../../../shared/ui/more-menu';

/**
 * The bar for any other layer (an adjustment, an effect): what people set
 * first and the ⋯ menu; the rest is in All settings. While that is open it
 * has them all, so the bar is the layer's name and ⋯ alone, as it is while
 * several layers are picked.
 */
function EffectBar({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const settings = useBeginner((s) => s.settings);
  const many = useManyPicked(photo.id);
  const tool = getTool(step.toolId);
  if (!tool) return null;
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
      {settings || many ? null : (
        <div
          key={step.id}
          className="-mx-3 max-h-72 overflow-y-auto px-3 scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent"
        >
          <ToolForm photo={photo} step={step} idPrefix="bar" top />
        </div>
      )}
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
