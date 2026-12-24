'use client';

import { changedValues, type Step } from '@photo/doc';
import { isBound, materialize, readPath, valuesOf } from '@photo/engine';
import { getTool } from '@photo/engine-tools';

import type { Photo } from '../../../entities/photo';
import { SettingRow } from './setting-row';

/**
 * One setting of a layer on its own, as its form shows it: for a part of a
 * screen that puts it beside quicker picks of the same value. The form
 * beside it leaves it out (`omit`).
 */
export function Setting({
  photo,
  step,
  field,
  idPrefix,
}: {
  photo: Photo;
  step: Step;
  field: string;
  idPrefix: string;
}) {
  const tool = getTool(step.toolId);
  const own = tool?.fields[field];
  if (!tool || !own) return null;
  return (
    <SettingRow
      id={`${idPrefix}-${step.id}-${field}`}
      photoId={photo.id}
      stepId={step.id}
      toolId={tool.id}
      field={field}
      value={
        isBound(own)
          ? readPath(materialize(tool, step), own.bind)
          : valuesOf(tool, step)[field]
      }
      changed={changedValues(photo, step).get(field)}
    />
  );
}
