'use client';

import { useT } from '@photo/editor';
import { Switch } from '@photo/ui/components/switch';
import { HelpTip } from '@photo/ui-fields';
import { useId } from 'react';

import { changeLike, type LikeTool, useLike } from '../model/tools/like';
import { ValueLine } from './px-slider';

function SwitchLine({
  name,
  help,
  checked,
  onChange,
}: {
  name: string;
  help?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  const t = useT();
  const id = useId();
  return (
    <div className="flex min-h-9 items-center gap-1 pointer-coarse:min-h-11">
      <label htmlFor={id} className="text-(length:--text-ui) whitespace-nowrap">
        {name}
      </label>
      {help ? <HelpTip label={t('How it works')}>{help}</HelpTip> : null}
      <Switch
        id={id}
        className="ml-auto"
        checked={checked}
        onCheckedChange={onChange}
      />
    </div>
  );
}

/** A brush that reaches only what is like the color its middle goes over: whether it does, and what is like it. */
export function LikeOptions({ tool }: { tool: LikeTool }) {
  const t = useT();
  const id = useId();
  const { on, tolerance, once, joined } = useLike((s) => s[tool]);
  return (
    <div className="grid grid-cols-1" data-like={on ? 'on' : 'off'}>
      <SwitchLine
        name={t('Only like colors')}
        help={t(
          'Reaches only colors like the one under the middle of the brush, so it stops at edges.',
        )}
        checked={on}
        onChange={(on) => changeLike(tool, { on })}
      />
      {on ? (
        <>
          <ValueLine
            id={id}
            name={t('Tolerance')}
            value={tolerance}
            least={1}
            most={100}
            toSlider={(value) => value / 100}
            fromSlider={(at) => Math.max(1, Math.round(at * 100))}
            onChange={(tolerance) => changeLike(tool, { tolerance })}
          />
          <SwitchLine
            name={t('Only what is joined')}
            checked={joined}
            onChange={(joined) => changeLike(tool, { joined })}
          />
          <SwitchLine
            name={t('Only like where it began')}
            checked={once}
            onChange={(once) => changeLike(tool, { once })}
          />
        </>
      ) : null}
    </div>
  );
}
