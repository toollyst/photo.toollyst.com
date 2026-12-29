'use client';

import { layerFrame, msg, type Photo, useT } from '@photo/editor';
import type { VectorLiquifyTool } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  AsteriskIcon,
  ChevronDownIcon,
  CloudIcon,
  ExpandIcon,
  type LucideIcon,
  PointerIcon,
  ShrinkIcon,
  TornadoIcon,
  WavesIcon,
} from 'lucide-react';
import { useId } from 'react';

import { BarChip } from '../../../shared/ui/glass';
import { BrushSizeLine, BrushSizeRow } from '../../../shared/ui/px-brush-size';
import { ValueLine } from '../../../shared/ui/px-slider';
import { ToolMenu, ToolSwitch } from '../../../shared/ui/tool-switch';
import { Says } from '../../../shared/ui/ways';
import { LIQUIFY } from '../model/settings';
import { COUNTED, useShapeLiquify } from '../model/shape-liquify';
import { ICON, RESHAPING } from './parts';

const WAYS: { way: VectorLiquifyTool; name: string; icon: LucideIcon }[] = [
  { way: 'warp', name: msg('Push'), icon: PointerIcon },
  { way: 'twirl', name: msg('Twirl'), icon: TornadoIcon },
  { way: 'pucker', name: msg('Pinch'), icon: ShrinkIcon },
  { way: 'bloat', name: msg('Swell'), icon: ExpandIcon },
  { way: 'scallop', name: msg('Scallop'), icon: CloudIcon },
  { way: 'crystallize', name: msg('Spikes'), icon: AsteriskIcon },
  { way: 'wrinkle', name: msg('Wrinkle'), icon: WavesIcon },
];

/** Liquify's options where shapes are selected, in the column. */
export function ShapeLiquifyOptions({ photo }: { photo: Photo }) {
  const t = useT();
  const id = useId();
  const { way, strength, many } = useShapeLiquify();
  return (
    <div className="grid grid-cols-1 gap-3">
      <ToolSwitch photoId={photo.id} tool={LIQUIFY} {...RESHAPING} />
      <Says>
        {t('Brush over the shape: its outline goes along, and is one still.')}
      </Says>
      <fieldset
        aria-label={t('What the brush does')}
        className="m-0 grid min-w-0 grid-cols-2 gap-1 border-0 p-0"
      >
        {WAYS.map(({ way: each, name, icon: Icon }) => (
          <BarChip
            key={each}
            data-shape-way={each}
            pressed={way === each}
            onClick={() => useShapeLiquify.setState({ way: each })}
            className="min-w-0 justify-start"
          >
            <Icon />
            {t(name, undefined, 'liquify')}
          </BarChip>
        ))}
      </fieldset>
      <div className="grid grid-cols-1">
        <BrushSizeLine frame={layerFrame(photo)} tool={LIQUIFY} />
        <ValueLine
          id={`${id}-strength`}
          name={t('Strength', undefined, 'brush')}
          value={strength}
          unit="%"
          least={1}
          most={100}
          toSlider={(value) => value / 100}
          fromSlider={(at) => Math.max(1, Math.round(at * 100))}
          onChange={(next) => useShapeLiquify.setState({ strength: next })}
        />
        <ValueLine
          id={`${id}-many`}
          name={t('How many')}
          value={many}
          least={0}
          most={15}
          disabled={!COUNTED.has(way)}
          toSlider={(value) => value / 15}
          fromSlider={(at) => Math.round(at * 15)}
          onChange={(next) => useShapeLiquify.setState({ many: next })}
        />
      </div>
    </div>
  );
}

/** The same in a phone's row. */
export function ShapeLiquifyRow({ photo }: { photo: Photo }) {
  const t = useT();
  const { way } = useShapeLiquify();
  const now = WAYS.find((each) => each.way === way) ?? WAYS[0];
  return (
    <>
      <ToolMenu photoId={photo.id} tool={LIQUIFY} {...RESHAPING} brief />
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <BarChip
              data-shape-way-menu
              aria-label={t('What the brush does')}
              className="h-11 shrink-0 gap-1 px-2"
            />
          }
        >
          <now.icon className={ICON} />
          {t(now.name, undefined, 'liquify')}
          <ChevronDownIcon className="size-3.5" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48">
          <DropdownMenuRadioGroup
            value={way}
            onValueChange={(next) =>
              useShapeLiquify.setState({ way: next as VectorLiquifyTool })
            }
          >
            {WAYS.map(({ way: each, name, icon: Icon }) => (
              <DropdownMenuRadioItem
                key={each}
                value={each}
                closeOnClick
                className="pointer-coarse:min-h-11"
              >
                <Icon className={ICON} />
                {t(name, undefined, 'liquify')}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>
      <BrushSizeRow frame={layerFrame(photo)} tool={LIQUIFY} />
    </>
  );
}
