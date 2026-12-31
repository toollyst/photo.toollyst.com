'use client';

import {
  cn,
  finishPieces,
  type Photo,
  putDown,
  toolOf,
  useHeldTool,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import type { ComponentType } from 'react';

import { useStill } from '../../../shared/lib/use/use-still';
import { openSheet } from '../../../shared/model/column';
import { useTarget } from '../../../shared/model/stage/looking';
import { TargetName } from './title';
import { ToolName } from './tool-name';
import { ToolRow } from './tool-row';

/** Over the stage: what it says is read on a bright photo zoomed in behind it too. */
const ROW =
  'flex h-13 items-center gap-2 bg-background/90 px-3 backdrop-blur-sm';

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
  const inHand = toolOf(useHeldTool(photo.id));
  const tool = inHand?.kind === 'held' ? inHand : null;
  /** Which of its words the values' button says. */
  const opens = target.kind === 'photo' ? 0 : target.kind === 'step' ? 1 : 2;

  if (tool?.Row) {
    const End = tool.RowEnd;
    return (
      <div className={className}>
        <section data-bar={tool.id} aria-label={t(tool.name)} className={ROW}>
          <ToolName photoId={photo.id} tool={tool} />
          {/* More than fits slides, beside what stays. */}
          {End || tool.finds || tool.onArea ? (
            <>
              <div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-1 scrollbar-none">
                <tool.Row photoId={photo.id} />
              </div>
              {End ? <End photoId={photo.id} /> : null}
            </>
          ) : (
            <tool.Row photoId={photo.id} />
          )}
          <Button
            size="sm"
            // An outline is closed, and its tool stays for the next one.
            onClick={() => finishPieces(photo.id) || putDown(photo.id)}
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
         * As wide for any short name, so nothing moves with what it says; up
         * to one line of the longest name the app gives, which pushes the
         * tools to where they slide.
         */}
        <TargetName photo={photo} className="min-w-20 max-w-42 shrink-0" />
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
          photo={photo}
          // What is left, however many there are: a layer has its mask's too.
          className="min-w-0 flex-1 overflow-x-auto scrollbar-none"
        />
      </div>
    </div>
  );
}
