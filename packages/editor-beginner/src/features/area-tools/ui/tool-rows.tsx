'use client';

import {
  getThing,
  heldTool,
  itemsOf,
  ModelsCard,
  msg,
  putDown,
  type ReadThing,
  THINGS,
  toolCommand,
  useFinding,
  useHeldTool,
  useKeyLabels,
  useT,
} from '@photo/editor';
import { Button } from '@photo/ui/components/button';
import {
  CloudSunIcon,
  FocusIcon,
  ImageMinusIcon,
  SquareUserIcon,
} from 'lucide-react';
import { pressTool } from '../../../shared/lib/photo-layers';
import { keysOf } from '../../../shared/lib/stage/drag-on-stage';
import { toolsIn } from '../../../shared/lib/tool-order';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { ThingCard } from '../../../shared/ui/thing-card';
import { pressFind } from '../model/find';
import { useWords } from '../model/named';
import { NamedFinder, WordsTile } from './named';

/** What a press alone finds. */
export const FINDS = [
  { thing: 'subject', name: msg('Subject'), icon: SquareUserIcon },
  { thing: 'background', name: msg('Background'), icon: ImageMinusIcon },
  { thing: 'sky', name: msg('Sky'), icon: CloudSunIcon },
  { thing: 'focus', name: msg('Focus'), icon: FocusIcon },
] as const;

const THINGS_PRESSED = FINDS.map(({ thing }) => thing);

/**
 * The tools that select a part of the photo: those that draw it, by their
 * pictures; what a press finds; those that find what is pressed on the
 * photo; and the words to find things by. What a model is missing for says so right under it.
 */
export function ToolRows({
  photoId,
  finds,
}: {
  photoId: string;
  /** What the tool in hand finds; null for one that draws. */
  finds: ReadThing | null;
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const held = useHeldTool(photoId);
  const open = useWords((s) => s.open);
  const busy = useFinding(({ now }) =>
    now?.photoId === photoId ? now.thing : null,
  );
  // What the words need holds what the tool does.
  const asking = useFinding(
    ({ now }) =>
      now?.photoId === photoId &&
      now.thing === 'named' &&
      (now.stage === 'models' || now.stage === 'failed'),
  );
  const all = toolsIn('area').filter((tool) => !tool.onArea);
  const take = (id: string) => id !== held && pressTool(photoId, id);
  return (
    <div className="grid grid-cols-1 gap-1.5">
      <div
        role="toolbar"
        aria-label={t('Draw what to select')}
        className="flex gap-1"
      >
        {all
          .filter((tool) => !tool.finds)
          .map((tool) => {
            const Icon = tool.icon;
            return (
              <BarTile
                key={tool.id}
                data-area-tool={tool.id}
                label={t(tool.name)}
                shortcut={keyOf(toolCommand(tool.id))}
                pressed={tool.id === held}
                onClick={() => take(tool.id)}
                icon={<Icon className="size-4" />}
                className="shrink-0 pointer-coarse:size-11"
              />
            );
          })}
      </div>
      <div
        role="toolbar"
        aria-label={t('Find and select')}
        className="flex flex-wrap gap-1"
      >
        {FINDS.map(({ thing, name }) => (
          <Button
            key={thing}
            variant="outline"
            size="sm"
            data-find={thing}
            aria-busy={busy === thing}
            onClick={(event) => void pressFind(photoId, thing, keysOf(event))}
            className="h-[34px] rounded-lg px-2 text-(length:--text-ui) pointer-coarse:h-11 pointer-coarse:min-w-11"
          >
            {t(name)}
          </Button>
        ))}
      </div>
      <ThingCard photoId={photoId} things={THINGS_PRESSED} />
      <div
        role="toolbar"
        aria-label={t('Find what you press')}
        className="flex flex-wrap gap-0.5"
      >
        {all
          .filter((tool) => tool.finds)
          .map((tool) => (
            <BarChip
              key={tool.id}
              data-area-tool={tool.id}
              pressed={tool.id === held}
              onClick={() => take(tool.id)}
              className="shrink-0 px-1 pointer-coarse:min-w-11 pointer-coarse:px-1.5"
            >
              {t(tool.name)}
            </BarChip>
          ))}
        <WordsTile />
      </div>
      {open ? <NamedFinder photoId={photoId} /> : null}
      {finds && !asking ? <ToolCard photoId={photoId} thing={finds} /> : null}
    </div>
  );
}

/** What the tool in hand is missing, from the moment it is taken; or that what it was pressed for failed. */
function ToolCard({ photoId, thing }: { photoId: string; thing: ReadThing }) {
  const failed = useFinding(
    ({ now }) =>
      now?.photoId === photoId && now.thing === thing && now.stage === 'failed',
  );
  if (failed) return <ThingCard photoId={photoId} things={[thing]} />;
  const tool = heldTool(photoId);
  return (
    <ModelsCard
      items={itemsOf(thing)}
      words={THINGS[thing].model}
      // Still in hand when they come, it goes on by itself.
      onGet={() => void getThing(thing, () => heldTool(photoId) === tool)}
      onClose={() => putDown(photoId)}
    />
  );
}
