'use client';

import { cn, type Photo, putDown, useHeldTool, useT } from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import type { ComponentType } from 'react';

import { useStill } from '../../../shared/lib/use-still';
import { openSheet, toolWithOptions } from '../../../shared/model/column';
import { useTarget } from '../../../shared/model/looking';
import { TargetName } from './title';
import { ToolRow } from './tool-row';
import { GroupTools } from './values';

const ROW = 'flex h-13 items-center gap-2 px-3';

/**
 * On a phone, the one line over the dock: the layers, what is selected and
 * its values (in a sheet), then the photo's tools, sliding when they are
 * more than fit. With a tool in hand, its options and Done.
 */
export function PhoneRow({
  photo: now,
  layers: Layers,
  className,
}: {
  photo: Photo;
  /** The layers' button: the selected one's picture, opening them all. */
  layers: ComponentType<{ photo: Photo }>;
  className?: string;
}) {
  const t = useT();
  const photo = useStill(now);
  const { target } = useTarget(photo);
  const tool = toolWithOptions(useHeldTool(photo.id));
  /** Which of its words the values' button says. */
  const opens = target.kind === 'photo' ? 0 : target.kind === 'step' ? 1 : 2;

  if (tool?.Row) {
    return (
      <div className={className}>
        <section data-bar={tool.id} aria-label={t(tool.name)} className={ROW}>
          <h2 className="shrink-0 text-(length:--text-ui) font-medium whitespace-nowrap">
            {t(tool.name)}
          </h2>
          <GroupTools photoId={photo.id} tool={tool} />
          <tool.Row photoId={photo.id} />
          <Button
            size="sm"
            onClick={() => putDown(photo.id)}
            className="shrink-0 pointer-coarse:h-11"
          >
            {t('Done')}
          </Button>
        </section>
      </div>
    );
  }
  return (
    <div className={className}>
      <div className={ROW}>
        <Layers photo={photo} />
        {/*
         * What the rest leaves it, so nothing moves with what it says; up
         * to one line of the longest name the app gives, which pushes the
         * tools to where they slide.
         */}
        <TargetName photo={photo} className="max-w-42 shrink-0 grow" />
        <Button
          variant="outline"
          onClick={openSheet}
          className="grid h-10 shrink-0 rounded-lg px-3 text-(length:--text-ui) whitespace-nowrap pointer-coarse:h-11"
        >
          {/* As wide as the longest of the three. */}
          {[t('Adjust'), t('Values'), t('Features')].map((word, index) => (
            <span
              key={word}
              aria-hidden={index !== opens}
              className={cn(
                'col-start-1 row-start-1',
                index !== opens && 'invisible',
              )}
            >
              {word}
            </span>
          ))}
        </Button>
        <ToolRow
          photoId={photo.id}
          className="min-w-0 shrink overflow-x-auto scrollbar-none"
        />
      </div>
    </div>
  );
}
