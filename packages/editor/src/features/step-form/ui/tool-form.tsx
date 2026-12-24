'use client';

import { changedValues, isResettable, ownValues, type Step } from '@photo/doc';
import {
  fieldSpec,
  getLayerSpec,
  isBound,
  layerKindOf,
  materialize,
  readPath,
  valuesOf,
} from '@photo/engine';
import { getTool, type SettingGroup } from '@photo/engine-tools';
import { Button } from '@photo/ui/components/button';
import { RotateCcwIcon } from 'lucide-react';
import { Fragment } from 'react';

import type { Photo } from '../../../entities/photo';
import { msg, useT } from '../../../shared/i18n';
import { shownGroups } from '../lib/shown';
import { resetSettings } from '../model/change';
import { setGroupsOpen, useOpenGroups } from '../model/folds';
import { SettingGroupSection, SettingRows } from './setting-group';
import { SettingRow } from './setting-row';

/** What the settings on top are called, read only: the panel says the layer's name. */
function topName(kind: string) {
  const spec = getLayerSpec(kind);
  return spec?.overlay
    ? msg('Content')
    : spec?.role === 'pixel'
      ? msg('Adjustment')
      : msg('Settings');
}

const NONE: readonly string[] = [];

const named = (
  group: SettingGroup,
): group is SettingGroup & { label: string } => !!group.label;

/**
 * A layer's settings in groups (`settingGroups`): what people set first on
 * top, the rest folded until opened, each setting that differs from the
 * layer's default marked and put back on its own, with its group or with
 * all of the layer's own. `top`: only the first group, for a bar. `omit`:
 * the settings shown elsewhere beside it, each only once (`Setting`).
 */
export function ToolForm({
  photo,
  step,
  idPrefix,
  top = false,
  omit = NONE,
}: {
  photo: Photo;
  step: Step;
  /** Before the controls' ids, so two forms of one step don't clash. */
  idPrefix: string;
  top?: boolean;
  omit?: readonly string[];
}) {
  const t = useT();
  const kind = layerKindOf(step.toolId) ?? '';
  const opened = useOpenGroups(kind);
  const tool = getTool(step.toolId);
  if (!tool) return null;
  const values = valuesOf(tool, step);
  const layers = materialize(tool, step);
  const changed = changedValues(photo, step);
  // What an override of an old document sets shows by the layer itself.
  const props = { ...values, ...layers[0].props };
  const groups = shownGroups(tool, props)
    .map((group) => ({
      ...group,
      keys: group.keys.filter((key) => !omit.includes(key)),
    }))
    .filter((group) => group.keys.length);
  const own = groups.filter((group) => group.own);
  const lastOwn = own.at(-1);
  const resettable = ownValues(tool.id).filter((key) =>
    isResettable(tool.id, key),
  );

  if (top ? !groups[0]?.own : !groups.length) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('Nothing to adjust. It applies as it is.')}
      </p>
    );
  }

  const rows = (group: SettingGroup) =>
    group.keys.map((key) => {
      const field = tool.fields[key];
      const spec = fieldSpec(tool, key);
      return (
        <SettingRow
          key={key}
          id={`${idPrefix}-${step.id}-${key}`}
          photoId={photo.id}
          stepId={step.id}
          toolId={tool.id}
          field={key}
          short={group.names?.[key]}
          value={isBound(field) ? readPath(layers, field.bind) : values[key]}
          // A gradient's colors show between its ends.
          values={
            spec.type === 'stops' && spec.ends
              ? Object.fromEntries(spec.ends.map((end) => [end, props[end]]))
              : undefined
          }
          changed={changed.get(key)}
        />
      );
    });

  if (top) {
    const [first] = groups;
    return (
      <section aria-label={t(first.label ?? topName(kind))}>
        {first.label ? (
          <h3 className="pb-2 text-xs font-medium whitespace-nowrap">
            {t(first.label)}
          </h3>
        ) : null}
        <SettingRows>{rows(first)}</SettingRows>
      </section>
    );
  }

  const anyOwn = resettable.some((key) => changed.has(key));
  const resetAll = resettable.length ? (
    <Button
      type="button"
      variant="outline"
      size="sm"
      // Not `disabled`: it keeps the focus after it is used.
      aria-disabled={!anyOwn}
      className="my-3 w-full aria-disabled:opacity-50 pointer-coarse:h-11"
      onClick={() => {
        if (anyOwn)
          resetSettings(photo.id, step.id, { within: ownValues(tool.id) });
      }}
    >
      <RotateCcwIcon />
      {t('Reset values')}
    </Button>
  ) : null;

  return (
    <div data-step={step.id}>
      {groups.map((group) => (
        <Fragment key={group.id}>
          {named(group) ? (
            <SettingGroupSection
              group={group}
              open={opened[group.id] ?? group.open}
              changed={group.keys.filter((key) => changed.has(key)).length}
              onOpenChange={(open) => setGroupsOpen(kind, [group.id], open)}
              onReset={() =>
                resetSettings(photo.id, step.id, { within: group.keys })
              }
            >
              {rows(group)}
            </SettingGroupSection>
          ) : (
            <section aria-label={t(topName(kind))} className="pb-3">
              <SettingRows>{rows(group)}</SettingRows>
            </section>
          )}
          {group === lastOwn ? resetAll : null}
        </Fragment>
      ))}
    </div>
  );
}
