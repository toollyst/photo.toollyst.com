'use client';

import {
  type AnyTool,
  COMMON_PIXEL_PROPS,
  type FormValues,
  fieldSpec,
  getLayerSpec,
  isBound,
  isFieldVisible,
  layerKindOf,
  materialize,
  REGION_PROPS,
  readPath,
  type ToolRequest,
  valuesOf,
} from '@photo/engine';

import { PropControl } from './prop-control';

type ToolFormProps = {
  tool: AnyTool;
  request: ToolRequest;
  /** Unique per step, so control ids don't clash. */
  idPrefix: string;
  onChange: (values: FormValues) => void;
};

/** A manual layer's settings, in the order people look for them. */
function layerSections(tool: AnyTool, kind: string) {
  const spec = getLayerSpec(kind);
  const keys = Object.keys(tool.fields);
  const placed = (key: string) => spec?.props[key]?.type === 'transform';
  // Where a layer that works on part of the image applies.
  const regional = (key: string) =>
    !!spec && 'scope' in spec.props && key in REGION_PROPS;
  const blend = (key: string) => key in COMMON_PIXEL_PROPS;
  return [
    {
      label: spec?.overlay
        ? 'Content'
        : spec?.role === 'pixel'
          ? 'Adjustment'
          : 'Settings',
      keys: keys.filter((key) => !placed(key) && !regional(key) && !blend(key)),
    },
    { label: 'Placement', keys: keys.filter(placed) },
    { label: 'Area', keys: keys.filter(regional) },
    { label: 'Blend', keys: keys.filter(blend) },
  ];
}

/**
 * The tool's request form: only the fields the tool exposes, with controls
 * from the engine. A manual layer shows every setting, in sections.
 */
export function ToolForm({ tool, request, idPrefix, onChange }: ToolFormProps) {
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
        This tool has nothing to set. It applies as it is.
      </p>
    );
  }

  const fields = (keys: string[]) =>
    keys.map((key) => {
      const field = tool.fields[key];
      return (
        <PropControl
          key={key}
          id={`${idPrefix}-${key}`}
          spec={fieldSpec(tool, key)}
          value={isBound(field) ? readPath(layers, field.bind) : values[key]}
          onChange={(value) => onChange({ ...values, [key]: value })}
        />
      );
    });

  if (!kind) {
    return (
      <div className="grid grid-cols-1 gap-5">{fields(sections[0].keys)}</div>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-6">
      {sections.map((section) => (
        <section
          key={section.label}
          aria-label={section.label}
          className="grid grid-cols-1 gap-5 border-t pt-4 first:border-t-0 first:pt-0"
        >
          <h3 className="text-[11px] font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground uppercase">
            {section.label}
          </h3>
          {fields(section.keys)}
        </section>
      ))}
    </div>
  );
}
