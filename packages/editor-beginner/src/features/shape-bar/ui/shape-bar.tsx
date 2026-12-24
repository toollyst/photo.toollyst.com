'use client';

import type { Step } from '@photo/doc';
import { msg, type Photo, usePhotoStore, useT } from '@photo/editor';
import { valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import {
  CircleIcon,
  MessageSquareIcon,
  SquareIcon,
  StarIcon,
} from 'lucide-react';

import { defineLayerBar } from '../../../shared/lib/layer-bars';
import {
  BarChip,
  BarSeparator,
  BarTile,
  GlassBar,
  Swatch,
} from '../../../shared/ui/glass';
import { MoreMenu } from '../../../shared/ui/more-menu';
import { FILLS, fillIn, OUTLINE, paintOf } from '../lib/fills';

/** The shapes to switch between, and what each sets. */
const KINDS = [
  {
    id: 'circle',
    name: msg('Circle'),
    icon: CircleIcon,
    values: { shape: 'ellipse' },
  },
  {
    id: 'rounded',
    name: msg('Rounded'),
    icon: SquareIcon,
    values: { shape: 'rect', radius: 20 },
  },
  { id: 'star', name: msg('Star'), icon: StarIcon, values: { shape: 'star' } },
  {
    id: 'bubble',
    name: msg('Bubble'),
    icon: MessageSquareIcon,
    values: { shape: 'bubble', radius: 20 },
  },
] as const;

/**
 * The bar beside a shape: its kind, its fill (a color or a gradient), an
 * outline, and the ⋯ menu.
 */
function ShapeBar({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const tool = getTool(step.toolId);
  const values = tool ? valuesOf(tool, step) : step.values;
  const set = (changes: Record<string, unknown>) =>
    usePhotoStore.getState().editStepProps(
      photo.id,
      step.id,
      Object.entries(changes).map(([prop, value]) => [`layer.${prop}`, value]),
    );
  const outlined = Number(values.strokeWidth) > 0;
  const kindOf = KINDS.find(
    (kind) =>
      kind.values.shape === values.shape &&
      (kind.id !== 'rounded' || Number(values.radius) > 0),
  )?.id;
  const fillOf = fillIn(values);

  return (
    <GlassBar label={t('Shape')}>
      {KINDS.map(({ id, name, icon: Icon, values: kind }) => (
        <BarTile
          key={id}
          label={t(name)}
          pressed={kindOf === id}
          onClick={() => set(kind)}
          icon={<Icon className="size-4" />}
        />
      ))}
      <BarSeparator />
      {FILLS.map((fill) => (
        <Swatch
          key={fill.name}
          paint={paintOf(fill.values)}
          label={t(fill.name)}
          selected={fill === fillOf}
          onClick={() => set(fill.values)}
        />
      ))}
      <BarSeparator />
      <BarChip
        pressed={outlined}
        onClick={() => set(outlined ? { strokeWidth: 0 } : OUTLINE)}
      >
        <span
          aria-hidden="true"
          className="size-3.5 rounded-full border-2 border-current"
        />
        {t('Outline')}
      </BarChip>
      <BarSeparator />
      <MoreMenu photo={photo} step={step} />
    </GlassBar>
  );
}

/** The bar beside a shape (not a line: it has no fill). */
export const shapeBar = defineLayerBar({
  id: 'shape',
  when: (step) =>
    step?.toolId === 'layer:shape' && step.values.shape !== 'line',
  Bar: ({ photo, step }) =>
    step ? <ShapeBar photo={photo} step={step} /> : null,
});
