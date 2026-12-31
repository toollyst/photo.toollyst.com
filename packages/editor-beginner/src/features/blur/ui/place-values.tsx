'use client';

import type { Step } from '@photo/doc';
import {
  isRound,
  type Photo,
  pointAt,
  SettingRows,
  turnPoint,
  usePickedPin,
  usePickedPoint,
  useT,
  ValueRow,
} from '@photo/editor';
import {
  deletePoint,
  type FieldPin,
  type PathData,
  prop,
  valuesOf,
} from '@photo/engine';
import { getTool } from '@photo/engine-tools';
import {
  CircleIcon,
  MapPinPlusIcon,
  SplineIcon,
  SquareIcon,
  Trash2Icon,
} from 'lucide-react';

import { BLUR_LINES, BLUR_PINS } from '../../../shared/model/stage/blur';
import { TOOL_NAMES } from '../model/names';
import { write } from '../model/write';
import { PartButton, ToolButton } from './tool-button';

const PIN_BLUR = prop.number({
  label: 'Pin blur',
  default: 100,
  min: 0,
  max: 100,
  unit: '%',
  slider: true,
});

const settingOf = (step: Step, key: string) => {
  const tool = getTool(step.toolId);
  return tool ? valuesOf(tool, step)[key] : undefined;
};

/** The pin looked at, and what is done with it. */
export function usePin(photoId: string, step: Step) {
  const pins = (settingOf(step, 'pins') ?? []) as FieldPin[];
  const index = usePickedPin(step.id, pins.length);
  const set = (next: FieldPin[], key?: string) =>
    write(photoId, step.id, 'layer.pins', next, key);
  return {
    index,
    blur: pins[index]?.blur ?? 0,
    setBlur: (blur: number) =>
      set(
        pins.map((pin, i) => (i === index ? { ...pin, blur } : pin)),
        `blur:${index}`,
      ),
    /** Null for the last one: without any there is no blur. */
    remove:
      pins.length > 1 ? () => set(pins.filter((_, i) => i !== index)) : null,
  };
}

/** The point of the lines looked at, and what is done with it. */
export function usePoint(photoId: string, step: Step) {
  const path = (settingOf(step, 'path') ?? []) as PathData;
  const at = usePickedPoint(step.id, path);
  const without = at && deletePoint(path, at.subpath, at.point);
  const set = (next: PathData) => write(photoId, step.id, 'layer.path', next);
  return {
    round: !!at && isRound(pointAt(path, at)),
    turn: at ? () => set(turnPoint(path, at)) : null,
    /** Null for a point of the last line there is. */
    remove: without ? () => set(without) : null,
  };
}

/** Pins of a field blur: put on the photo, and how much the one looked at is blurred. */
export function PinValues({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const { index, blur, setBlur, remove } = usePin(photo.id, step);
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="grid grid-cols-2 gap-1.5">
        <ToolButton
          photoId={photo.id}
          tool={BLUR_PINS}
          name={TOOL_NAMES.pins}
          icon={MapPinPlusIcon}
        />
        <PartButton
          icon={Trash2Icon}
          disabled={!remove}
          onClick={() => remove?.()}
        >
          {t('Remove pin {number}', { number: index + 1 })}
        </PartButton>
      </div>
      <SettingRows inset>
        <ValueRow
          id={`${step.id}-pin`}
          field="blur"
          spec={PIN_BLUR}
          value={blur}
          onChange={(next) => setBlur(Number(next))}
          onReset={() => setBlur(PIN_BLUR.default)}
        />
      </SettingRows>
    </div>
  );
}

/** Lines of a path blur: drawn on the photo, and the point of them looked at. */
export function LineValues({ photo, step }: { photo: Photo; step: Step }) {
  const t = useT();
  const { round, turn, remove } = usePoint(photo.id, step);
  return (
    <div className="grid grid-cols-2 gap-1.5">
      <ToolButton
        photoId={photo.id}
        tool={BLUR_LINES}
        name={TOOL_NAMES.lines}
        icon={SplineIcon}
        className="col-span-2 justify-center"
      />
      <PartButton
        icon={round ? SquareIcon : CircleIcon}
        disabled={!turn}
        onClick={() => turn?.()}
      >
        {round ? t('Make it a corner') : t('Make it round')}
      </PartButton>
      <PartButton
        icon={Trash2Icon}
        disabled={!remove}
        onClick={() => remove?.()}
      >
        {t('Remove point')}
      </PartButton>
    </div>
  );
}
