'use client';

import {
  cn,
  finishPieces,
  type HeldTool,
  type Photo,
  putDown,
  toolOf,
  useHeldTool,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { ChevronDownIcon } from 'lucide-react';
import { type ComponentType, Fragment } from 'react';

import { pressTool } from '../../../shared/lib/photo-layers';

import { toolsIn } from '../../../shared/lib/tool-order';
import { useStill } from '../../../shared/lib/use-still';
import { openSheet } from '../../../shared/model/column';
import { useTarget } from '../../../shared/model/looking';
import { TargetName } from './title';
import { ToolRow } from './tool-row';

/** Over the stage: what it says is read on a bright photo zoomed in behind it too. */
const ROW =
  'flex h-13 items-center gap-2 bg-background/90 px-3 backdrop-blur-sm';

/** The name of the tool in hand; one of several in its group is picked from here. */
function ToolName({ photoId, tool }: { photoId: string; tool: HeldTool }) {
  const t = useT();
  const all = toolsIn(tool.group);
  // Those of the values are each for its own: another is not taken from here.
  if (tool.group === 'color' || all.length < 2) {
    return (
      <h2 className="shrink-0 text-(length:--text-ui) font-medium whitespace-nowrap">
        {t(tool.name)}
      </h2>
    );
  }
  const Icon = tool.icon;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t('Tool: {name}', { name: t(tool.name) })}
        className="flex h-9 shrink-0 items-center gap-1 rounded-lg bg-accent px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:h-11"
      >
        <Icon className="size-4" />
        <ChevronDownIcon className="size-3.5 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-max">
        {all.map((each, index) => {
          const Own = each.icon;
          return (
            <Fragment key={each.id}>
              {/* Those that find stand apart from those drawn with. */}
              {index && each.finds !== all[index - 1].finds ? (
                <DropdownMenuSeparator />
              ) : null}
              <DropdownMenuItem
                data-tool={each.id}
                onClick={() =>
                  each.id !== tool.id && pressTool(photoId, each.id)
                }
                className="pointer-coarse:min-h-11"
              >
                <Own />
                {t(each.name)}
              </DropdownMenuItem>
            </Fragment>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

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
