'use client';

import {
  isStepOn,
  msg,
  type Photo,
  RowActions,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import { cn } from '@photo/ui/lib/utils';

import { zoneSteps } from '../lib/zones';

const SECTIONS = [
  {
    zone: 'canvas',
    title: msg('Canvas'),
    label: msg('Canvas settings'),
    empty: msg('Crop, resize and rotate from Tools show here.'),
  },
  {
    zone: 'export',
    title: msg('Export'),
    label: msg('Export settings'),
    empty: msg('Format, quality and file size from Tools show here.'),
  },
] as const;

/**
 * The Output's own settings, as in Photoshop's Image and Export menus: what
 * frames the picture (canvas) and how it is saved (export). They are not
 * layers, so they live here rather than in the Layers window.
 */
export function OutputSteps({ photo }: { photo: Photo }) {
  const t = useT();
  const { select, toggleStep, removeStep } = usePhotoStore.getState();
  return (
    <div className="grid grid-cols-1 gap-4 px-4 pb-4">
      {SECTIONS.map(({ zone, title, label, empty }) => {
        const steps = zoneSteps(photo, zone);
        return (
          <section key={zone} aria-label={t(label)} className="grid gap-1.5">
            <h3 className="text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground uppercase">
              {t(title)}
            </h3>
            {steps.length ? (
              <ol className="grid grid-cols-1 gap-1">
                {steps.map(({ step, index }) => {
                  const tool = getTool(step.toolId);
                  const name = tool ? t(tool.name) : t('Unavailable tool');
                  const on = isStepOn(photo, step);
                  return (
                    <li
                      key={step.id}
                      className="group/step relative min-w-0 rounded-xl border transition-colors hover:bg-muted"
                    >
                      {/* The section names what these are: no icon, so the
                          name and its summary get the row's width. */}
                      <button
                        type="button"
                        onClick={() =>
                          select(photo.id, { kind: 'step', stepId: step.id })
                        }
                        className={cn(
                          'block min-h-11 w-full rounded-xl py-1.5 pr-2 pl-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                          !on && 'opacity-55',
                        )}
                      >
                        <span
                          className={cn(
                            'block pr-13 text-sm whitespace-nowrap',
                            !on && 'line-through',
                          )}
                        >
                          {name}
                        </span>
                        <span className="block font-mono text-[11px] whitespace-nowrap text-muted-foreground">
                          {on
                            ? tool
                              ? tool.summarize(valuesOf(tool, step), t)
                              : ''
                            : t('hidden')}
                        </span>
                      </button>
                      <span className="absolute top-1 right-0">
                        <RowActions
                          name={name}
                          enabled={step.enabled}
                          onToggle={() => toggleStep(photo.id, index)}
                          onRemove={() => removeStep(photo.id, index)}
                        />
                      </span>
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {t(empty)}
              </p>
            )}
          </section>
        );
      })}
    </div>
  );
}
