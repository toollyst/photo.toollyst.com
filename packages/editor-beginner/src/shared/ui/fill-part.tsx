'use client';

import type { Step } from '@photo/doc';
import {
  ColorButton,
  msg,
  type Photo,
  setGroupsOpen,
  useT,
} from '@photo/editor';
import { gradedFill, turnedFill } from '@photo/engine';
import { type CSSProperties, useId } from 'react';

import { FILLS, fillIn, paintOf } from '../lib/fills';
import { useSteady } from '../lib/use/use-steady';
import { selectedLayer } from '../model/layer-values';
import { GradientBar } from './color/gradient-bar';
import { BarTile, Swatch } from './glass';
import { PATTERN_KEYS, PatternPicker } from './pattern-picker';
import { ValueLine } from './px-slider';
import { ToolButton } from './tool-button';

/** The tool that drags a gradient on the photo. */
export const GRADIENT_TOOL = 'gradient';

/** Takes the gradient tool in hand. */
export const GradientButton = ({ photoId }: { photoId: string }) => (
  <ToolButton photoId={photoId} id={GRADIENT_TOOL} />
);

/** What the part shows of a fill's values: the form leaves them out. */
export const FILL_KEYS = [
  'fillStyle',
  'fill',
  'fillEnd',
  'fillStops',
  'fillAngle',
  'fillFrom',
  'fillTo',
  'fillPoints',
  ...PATTERN_KEYS,
] as const;

const DOTS =
  'radial-gradient(circle at 25% 25%, currentColor 1.5px, transparent 2px), radial-gradient(circle at 75% 75%, currentColor 1.5px, transparent 2px)';

type Kind = { kind: string; name: string; look: CSSProperties };

/** The ways to fill, each a small picture of itself in the words' color. */
const KINDS: readonly Kind[] = [
  {
    kind: 'none',
    name: msg('No fill'),
    look: {
      background:
        'linear-gradient(to top right, transparent 46%, currentColor 46% 54%, transparent 54%)',
    },
  },
  {
    kind: 'solid',
    name: msg('One color'),
    look: { background: 'currentColor' },
  },
  {
    kind: 'gradient',
    name: msg('Linear gradient'),
    look: {
      background: 'linear-gradient(to right, currentColor, transparent)',
    },
  },
  {
    kind: 'radial',
    name: msg('Radial gradient'),
    look: { background: 'radial-gradient(currentColor, transparent 75%)' },
  },
  {
    kind: 'reflected',
    name: msg('Reflected gradient'),
    look: {
      background:
        'linear-gradient(to right, transparent, currentColor, transparent)',
    },
  },
  {
    kind: 'angle',
    name: msg('Angle gradient'),
    look: { background: 'conic-gradient(currentColor, transparent)' },
  },
  {
    kind: 'diamond',
    name: msg('Diamond gradient'),
    look: {
      background:
        'conic-gradient(from 45deg, currentColor 25%, transparent 25% 50%, currentColor 50% 75%, transparent 75%)',
    },
  },
  {
    kind: 'freeform',
    name: msg('Freeform gradient'),
    look: {
      background:
        'radial-gradient(circle at 25% 30%, currentColor, transparent 55%), radial-gradient(circle at 80% 75%, currentColor, transparent 45%)',
    },
  },
  { kind: 'pattern', name: msg('Pattern'), look: { background: DOTS } },
];

/** One color, or colors along a line or out from a middle. */
export const PAINT_KINDS: readonly Kind[] = KINDS.filter(({ kind }) =>
  ['solid', 'gradient', 'radial'].includes(kind),
);

/** What can be poured into a space: the same, or a pattern. */
export const POUR_KINDS: readonly Kind[] = KINDS.filter(({ kind }) =>
  ['solid', 'gradient', 'radial', 'pattern'].includes(kind),
);

type FillKindsProps = {
  kinds: readonly Kind[];
  value: string;
  onPick: (kind: string) => void;
};

/** A row of ways to fill, one of them picked. */
export function FillKinds({ kinds, value, onPick }: FillKindsProps) {
  const pick = useSteady(onPick);
  return <KindsRow kinds={kinds} value={value} onPick={pick} />;
}

function KindsRow({ kinds, value, onPick }: FillKindsProps) {
  const t = useT();
  return (
    <div role="toolbar" aria-label={t('Fill type')} className="flex flex-wrap">
      {kinds.map((each) => (
        <BarTile
          key={each.kind}
          data-kind={each.kind}
          label={t(each.name)}
          pressed={each.kind === value}
          onClick={() => onPick(each.kind)}
          icon={
            <span
              aria-hidden="true"
              className="size-4.5 rounded-[5px] ring-[1.5px] ring-current ring-inset"
              style={each.look}
            />
          }
          className="size-9 shrink-0 pointer-coarse:size-11"
        />
      ))}
    </div>
  );
}

/**
 * The fill of a shape or a path: which kind, its color or the colors it
 * runs through, and the way to drag it on the photo.
 */
export function FillPart({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const id = useId();
  const layer = selectedLayer(photo, step);
  const { values, set } = layer;
  const color = String(values.fill);
  const none = values.fillStyle === 'solid' && color === 'transparent';
  const kind = none ? 'none' : String(values.fillStyle);
  const pick = (next: string) => {
    // How it is laid is in the form's own group.
    if (next === 'pattern') {
      setGroupsOpen(step.toolId.slice('layer:'.length), ['Fill'], true);
    }
    set(
      next === 'none'
        ? { fillStyle: 'solid', fill: 'transparent' }
        : {
            fillStyle: next,
            // From nothing, something that shows.
            ...(color === 'transparent' ? { fill: '#ffffff' } : {}),
          },
    );
  };
  const quick = fillIn(values);
  return (
    <section
      aria-label={t('Fill')}
      data-fill={kind}
      className="grid grid-cols-1 gap-2"
    >
      <FillKinds kinds={KINDS} value={kind} onPick={pick} />
      {kind === 'solid' || kind === 'none' ? (
        <div className="flex items-center">
          {FILLS.map((each) => (
            <Swatch
              key={each.name}
              paint={paintOf(each.values)}
              label={t(each.name)}
              selected={each === quick}
              onClick={() => set(each.values)}
            />
          ))}
          <ColorButton
            label={t('Fill color')}
            value={color}
            alpha="part"
            place={{ stepId: step.id, at: 'fill' }}
            onChange={(fill) => set({ fill })}
            className="ml-2"
          />
        </div>
      ) : null}
      {kind === 'pattern' ? (
        <PatternPicker photo={photo} step={step} layer={layer} />
      ) : null}
      {gradedFill(values) && values.fillGradientType !== 'noise' ? (
        <GradientBar photo={photo} where={{ stepId: step.id, of: 'fill' }} />
      ) : null}
      {turnedFill(values) ? (
        <ValueLine
          id={`${id}-angle`}
          name={t('Angle')}
          unit="°"
          value={Math.round(Number(values.fillAngle))}
          least={0}
          most={360}
          toSlider={(at) => at / 360}
          fromSlider={(at) => Math.round(at * 360)}
          onChange={(fillAngle) => set({ fillAngle })}
          of={layer}
          keys={['fillAngle']}
        />
      ) : null}
      {gradedFill(values) || kind === 'freeform' ? (
        <GradientButton photoId={photo.id} />
      ) : null}
    </section>
  );
}
