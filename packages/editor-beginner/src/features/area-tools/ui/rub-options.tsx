'use client';

import {
  cn,
  itemsOf,
  msg,
  useFinding,
  useMaskHeld,
  useModelsNeed,
  useT,
} from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import { HelpTip } from '@photo/ui-fields';
import { MinusIcon, PlusIcon, SlidersHorizontalIcon } from 'lucide-react';
import { useEffect, useId } from 'react';

import { useFrame } from '../../../shared/lib/use-frame';
import { openOptions } from '../../../shared/model/column';
import { BarTile } from '../../../shared/ui/glass';
import { BrushSizeLine, BrushSizeRow } from '../../../shared/ui/px-brush-size';
import { ValueLine } from '../../../shared/ui/px-slider';
import {
  OBJECT_BRUSH,
  QUICK_TOOL,
  takesAway,
  useObjectDrag,
  useRub,
} from '../model/rub';
import { DeselectTile } from './change-buttons';
import { ToolRows } from './tool-rows';

const TILE = 'shrink-0 pointer-coarse:size-11';

const WAYS = [
  {
    back: false,
    name: msg('Add to the selection'),
    onMask: msg('Add to the mask'),
    icon: PlusIcon,
  },
  {
    back: true,
    name: msg('Take from the selection'),
    onMask: msg('Take from the mask'),
    icon: MinusIcon,
  },
];

/** What a stroke does; with ⌥ held, the other way round. */
export function RubButtons({
  photoId,
  className,
}: {
  photoId: string;
  className?: string;
}) {
  const t = useT();
  const away = useRub(takesAway);
  const masked = !!useMaskHeld(photoId);
  return (
    <div
      role="toolbar"
      aria-label={t('What the brush does')}
      className={cn('flex shrink-0 gap-1', className)}
    >
      {WAYS.map(({ back, name, onMask, icon: Icon }) => (
        <BarTile
          key={name}
          data-rub={back ? 'take' : 'add'}
          label={t(masked ? onMask : name)}
          shortcut={back ? '⌥' : undefined}
          pressed={away === back}
          onClick={() => useRub.setState({ back })}
          icon={<Icon className="size-4" />}
          className={TILE}
        />
      ))}
    </div>
  );
}

const share = {
  least: 0,
  most: 100,
  unit: '%',
  toSlider: (value: number) => value / 100,
  fromSlider: (at: number) => Math.round(at * 100),
};

/** The options of the brush that selects what it is rubbed over. */
export function RubOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const { spreads, soft } = useRub();
  const id = useId();
  return (
    <div className="grid grid-cols-1 gap-3">
      <ToolRows photoId={photoId} finds={null} />
      <RubButtons photoId={photoId} />
      <div className="grid grid-cols-1">
        <BrushSizeLine frame={frame} tool={QUICK_TOOL} />
        <div className="flex min-h-9 items-center gap-1.5 pointer-coarse:min-h-11">
          <label
            htmlFor={id}
            className="text-(length:--text-ui) whitespace-nowrap"
          >
            {t('Run out to the edges')}
          </label>
          <HelpTip label={t('How the brush selects')}>
            <p className="m-0">
              {t(
                'Rub over a thing: all of it is taken, up to its edges. Rub on for what is missing, and hold ⌥ to take away.',
              )}
            </p>
            <p className="m-0">
              {t(
                'A smaller brush sees smaller things. Off, only what you paint is selected.',
              )}
            </p>
          </HelpTip>
          <Switch
            id={id}
            data-rub-spreads
            checked={spreads}
            onCheckedChange={(on) => useRub.setState({ spreads: on })}
            className="ml-auto"
          />
        </div>
        <ValueLine
          id={`${id}-soft`}
          name={t('Soft edge')}
          value={spreads ? 0 : soft}
          disabled={spreads}
          onChange={(next) => useRub.setState({ soft: next })}
          {...share}
        />
      </div>
    </div>
  );
}

/** A brush in a phone's row: what it does and its size, the rest in a sheet. */
function BrushRow({ photoId, tool }: { photoId: string; tool: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  return (
    <>
      <RubButtons photoId={photoId} />
      <BrushSizeRow frame={frame} tool={tool} />
      <DeselectTile photoId={photoId} />
      <BarTile
        label={t('Options')}
        onClick={() => openOptions(photoId)}
        icon={<SlidersHorizontalIcon className="size-4" />}
        className={TILE}
      />
    </>
  );
}

export const RubRow = ({ photoId }: { photoId: string }) => (
  <BrushRow photoId={photoId} tool={QUICK_TOOL} />
);

const DRAGS = [
  { paints: false, name: msg('Box') },
  { paints: true, name: msg('Paint') },
];

/** What a drag with the object tool does: boxes the thing, or paints over it. */
export function ObjectDrag({ photoId }: { photoId: string }) {
  const t = useT();
  const frame = useFrame(photoId);
  const { paints } = useObjectDrag();
  const id = useId();
  return (
    <div className="grid grid-cols-1 gap-1">
      <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
        <span
          id={id}
          className="flex-1 text-(length:--text-ui) whitespace-nowrap"
        >
          {t('When you drag')}
        </span>
        <ToggleGroup
          aria-labelledby={id}
          variant="outline"
          size="sm"
          spacing={0}
          value={[paints ? 'paint' : 'box']}
          onValueChange={([next]) => {
            if (next) useObjectDrag.setState({ paints: next === 'paint' });
          }}
        >
          {DRAGS.map(({ paints: each, name }) => (
            <ToggleGroupItem
              key={name}
              value={each ? 'paint' : 'box'}
              className="px-3 text-xs whitespace-nowrap aria-pressed:bg-brand/10 aria-pressed:text-brand pointer-coarse:h-11"
            >
              {t(name, undefined, 'object')}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      {paints ? <BrushSizeLine frame={frame} tool={OBJECT_BRUSH} /> : null}
    </div>
  );
}

/** The object tool's row on a phone while it paints: up by itself when its model is asked for. */
export function ObjectBrushRow({ photoId }: { photoId: string }) {
  const stuck = useFinding(
    ({ now }) =>
      now?.photoId === photoId &&
      (now.stage === 'models' || now.stage === 'failed'),
  );
  const need = useModelsNeed(itemsOf('object'));
  const asks = stuck || need.state === 'missing' || need.state === 'failed';
  useEffect(() => {
    if (asks) openOptions(photoId);
  }, [asks, photoId]);
  return <BrushRow photoId={photoId} tool={OBJECT_BRUSH} />;
}
