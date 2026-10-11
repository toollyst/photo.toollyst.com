'use client';

import {
  type AnyTool,
  COMMON_PIXEL_PROPS,
  type FormValues,
  fieldSpec,
  getLayerSpec,
  isBound,
  isFieldVisible,
  type Knobs,
  layerKindOf,
  MASK_PROPS,
  materialize,
  REGION_PROPS,
  readPath,
  STYLE_PROPS,
  type ToolRequest,
  valuesOf,
} from '@photo/engine';
import { IconButton } from '@photo/ui-fields';
import { PinIcon } from 'lucide-react';
import { msg, useT } from '../../../shared/i18n';
import { cn } from '../../../shared/lib/utils';

import { FORM_GRID, PropControl } from './prop-control';

type ToolFormProps = {
  tool: AnyTool;
  request: ToolRequest;
  /** Unique per step, so control ids don't clash. */
  idPrefix: string;
  onChange: (values: FormValues) => void;
  /** Settings pinned for Quick view. Given with `onKnobsChange`, each gets a pin. */
  knobs?: Knobs;
  onKnobsChange?: (knobs: Knobs) => void;
};

const nameInputClass =
  'h-7 min-w-0 flex-1 rounded-lg border border-transparent bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30';

/** A manual layer's settings, in the order people look for them. */
function layerSections(tool: AnyTool, kind: string) {
  const spec = getLayerSpec(kind);
  const keys = Object.keys(tool.fields);
  const placed = (key: string) => spec?.props[key]?.type === 'transform';
  // Where a layer that works on part of the image applies.
  const regional = (key: string) =>
    !!spec && 'scope' in spec.props && key in REGION_PROPS;
  const blend = (key: string) => key in COMMON_PIXEL_PROPS;
  const mask = (key: string) => key in MASK_PROPS;
  const style = (key: string) => key in STYLE_PROPS;
  return [
    {
      label: spec?.overlay
        ? msg('Content')
        : spec?.role === 'pixel'
          ? msg('Adjustment')
          : msg('Settings'),
      keys: keys.filter(
        (key) =>
          !placed(key) &&
          !regional(key) &&
          !blend(key) &&
          !mask(key) &&
          !style(key),
      ),
    },
    { label: msg('Placement'), keys: keys.filter(placed) },
    { label: msg('Area'), keys: keys.filter(regional) },
    { label: msg('Mask'), keys: keys.filter(mask) },
    { label: msg('Blend'), keys: keys.filter(blend) },
    { label: msg('Style'), keys: keys.filter(style) },
  ];
}

/**
 * The tool's request form: only the fields the tool exposes, with controls
 * from the engine. A manual layer shows every setting, in sections.
 */
export function ToolForm({
  tool,
  request,
  idPrefix,
  onChange,
  knobs,
  onKnobsChange,
}: ToolFormProps) {
  const t = useT();
  const values = valuesOf(tool, request);
  const layers = materialize(tool, request);
  const shown = (key: string) => isFieldVisible(tool, key, values, layers);
  const kind = layerKindOf(tool.id);
  const sections = (
    kind
      ? layerSections(tool, kind)
      : [{ label: '', keys: Object.keys(tool.fields) }]
  )
    .map((section) => ({ ...section, keys: section.keys.filter(shown) }))
    .filter((section) => section.keys.length);

  if (!sections.length) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('This tool has nothing to set. It applies as it is.')}
      </p>
    );
  }

  const pin = (key: string, label: string) => {
    if (!onKnobsChange) return null;
    const pinned = !!knobs?.[key];
    return (
      <IconButton
        label={
          pinned
            ? t('Unpin {name} from Quick', { name: label })
            : t('Pin {name} to Quick', { name: label })
        }
        aria-pressed={pinned}
        icon={<PinIcon className={cn(pinned && 'fill-current')} />}
        className={cn('ml-auto size-6', pinned && 'text-brand')}
        onClick={() => {
          const next = { ...knobs };
          if (pinned) delete next[key];
          else next[key] = {};
          onKnobsChange(next);
        }}
      />
    );
  };

  const fields = (keys: string[]) =>
    keys.map((key) => {
      const field = tool.fields[key];
      const spec = fieldSpec(tool, key);
      const knob = knobs?.[key];
      const control = (
        <PropControl
          key={key}
          id={`${idPrefix}-${key}`}
          spec={spec}
          value={isBound(field) ? readPath(layers, field.bind) : values[key]}
          onChange={(value) => onChange({ ...values, [key]: value })}
          values={values}
          badge={pin(key, t(spec.label))}
          footer={
            knob && onKnobsChange ? (
              <label className="flex min-w-0 items-center gap-2 text-[11px] font-medium whitespace-nowrap text-brand">
                {t('In Quick as')}
                <input
                  type="text"
                  value={knob.label ?? ''}
                  placeholder={t(spec.label)}
                  aria-label={t('{name} name in Quick', {
                    name: t(spec.label),
                  })}
                  className={nameInputClass}
                  onChange={(event) => {
                    const label = event.target.value;
                    onKnobsChange({
                      ...knobs,
                      [key]: { ...knob, label: label || undefined },
                    });
                  }}
                />
              </label>
            ) : null
          }
        />
      );
      return knob && onKnobsChange ? (
        <div
          key={key}
          className="col-span-2 -m-2 grid grid-cols-subgrid rounded-xl bg-brand/5 p-2"
        >
          {control}
        </div>
      ) : (
        control
      );
    });

  if (!kind) {
    return <div className={FORM_GRID}>{fields(sections[0].keys)}</div>;
  }

  return (
    // One grid for every section, so the names line up from top to bottom.
    <div className={cn(FORM_GRID, 'gap-y-6')}>
      {sections.map((section) => (
        <section
          key={section.label}
          aria-label={t(section.label)}
          className="col-span-2 grid grid-cols-subgrid gap-y-4 border-t pt-4 first:border-t-0 first:pt-0"
        >
          <h3 className="col-span-2 text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground uppercase">
            {t(section.label)}
          </h3>
          {fields(section.keys)}
        </section>
      ))}
    </div>
  );
}
