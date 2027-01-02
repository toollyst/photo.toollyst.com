'use client';

import { patternsMade, USUAL_MARGIN } from '@photo/doc';
import {
  ColorControl,
  itemsOf,
  ModelsCard,
  msg,
  type Photo,
  PhotosControl,
  THINGS,
  useT,
} from '@photo/editor';
import { type FormValues, getLayerSpec, type PhotosProp } from '@photo/engine';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { useId } from 'react';

import { usePhotoPalette } from '../../../shared/lib/use/use-photo-palette';
import { useUses } from '../../../shared/model/tools/area-work';
import { Swatch } from '../../../shared/ui/glass';
import { MarginLine } from '../../../shared/ui/stage/margin-line';
import { LayerValues } from './layer-values';

type Change<Value> = {
  photo: Photo;
  value: Value;
  onChange: (value: Value) => void;
};

/** How a new layer mixes with what is under it: both ways that make one have it. */
const MIX = ['blend', 'opacity'] as const;

const PLAIN = ['#ffffff', '#000000'];
const COLOR = { label: msg('Color'), alpha: false };

/** A color to pick: plain ones, the photo's own, or any. */
export function ColorPick({ photo, value, onChange }: Change<string>) {
  const id = useId();
  const colors = [...new Set([...PLAIN, ...usePhotoPalette(photo)])];
  return (
    <div className="grid grid-cols-1 gap-2">
      <div className="-mx-[3px] flex flex-wrap gap-y-1.5">
        {colors.map((color) => (
          <Swatch
            key={color}
            paint={color}
            label={color}
            selected={color === value}
            onClick={() => onChange(color)}
          />
        ))}
      </div>
      <ColorControl id={id} spec={COLOR} value={value} onChange={onChange} />
    </div>
  );
}

/** Where a color or a pattern goes. */
function OnTop() {
  const t = useT();
  return (
    <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
      {t('On a new layer, over all there is.')}
    </p>
  );
}

export type ColorFill = { color: string } & FormValues;

export function ColorValues({ photo, value, onChange }: Change<ColorFill>) {
  return (
    <div className="grid grid-cols-1 gap-3">
      <ColorPick
        photo={photo}
        value={value.color}
        onChange={(color) => onChange({ ...value, color })}
      />
      <LayerValues
        kind="fill"
        fields={MIX}
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
      />
      <OnTop />
    </div>
  );
}

export type PatternPick = {
  /** A layer of this document made a pattern, by its id; a built-in one without. */
  art?: string;
} & FormValues;

/** The values a built-in pattern has, and those artwork does. */
const BUILT_IN = ['color', 'background', 'size', ...MIX] as const;
const ARTWORK = ['size', ...MIX] as const;

const ART = 'art:';

/** The built-in ones. */
const builtIn = () => {
  const spec = getLayerSpec('pattern')?.props.pattern;
  return spec?.type === 'select'
    ? spec.options.filter(({ value }) => value !== 'image')
    : [];
};

export function PatternValues({ photo, value, onChange }: Change<PatternPick>) {
  const t = useT();
  const id = useId();
  const made = patternsMade(photo);
  const { art } = value;
  return (
    <div className="grid grid-cols-1 gap-3">
      <div className="grid grid-cols-1 gap-1.5">
        <label htmlFor={id} className="text-(length:--text-ui)">
          {t('Pattern')}
        </label>
        <NativeSelect
          id={id}
          className="w-full"
          value={art ? `${ART}${art}` : String(value.pattern)}
          onChange={({ target }) => {
            const picked = target.value;
            onChange(
              picked.startsWith(ART)
                ? { ...value, art: picked.slice(ART.length) }
                : { ...value, art: undefined, pattern: picked },
            );
          }}
        >
          {builtIn().map((option) => (
            <NativeSelectOption key={option.value} value={option.value}>
              {t(option.label)}
            </NativeSelectOption>
          ))}
          {made.map(({ id: layer, name }) => (
            <NativeSelectOption key={layer} value={`${ART}${layer}`}>
              {name}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      <LayerValues
        kind="pattern"
        fields={art ? ARTWORK : BUILT_IN}
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
      />
      <OnTop />
    </div>
  );
}

export type AroundFill = { margin: number };

export const AROUND: AroundFill = { margin: USUAL_MARGIN };

/** Where it goes in: what it fills is what shows there. */
function FillsWhat({ photo }: { photo: Photo }) {
  const t = useT();
  const uses = useUses(photo);
  if (!uses) return null;
  const { on, name, held } = uses.fill;
  return (
    <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
      {held === 'blank'
        ? t('There is no photo here. Select a layer first.')
        : on === 'photo' || name === null
          ? t('Fills the photo, under all that is laid on it.')
          : t('Fills the picture that shows, ‘{name}’ with it.', {
              name: t(name),
            })}
    </p>
  );
}

export function AroundValues({ photo, value, onChange }: Change<AroundFill>) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <MarginLine
        photo={photo}
        value={value.margin}
        onChange={(margin) => onChange({ margin })}
      />
      <FillsWhat photo={photo} />
    </div>
  );
}

/** Filled by other shots of the scene, too: which. */
export type ShotFill = AroundFill & { photos: string[] };

const SHOTS = getLayerSpec('inpaint')?.props.photos as PhotosProp;

/** The shots it is filled from, one under another, and how far past the edge. */
export function ShotValues({ photo, value, onChange }: Change<ShotFill>) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-2">
      {value.photos.length ? null : (
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t('Open another photo of the same scene, then pick it here.')}
        </p>
      )}
      <PhotosControl
        id="fill-shots"
        spec={SHOTS}
        value={value.photos}
        onChange={(photos) => onChange({ ...value, photos })}
      />
      <AroundValues
        photo={photo}
        value={value}
        onChange={(next) => onChange({ ...value, ...next })}
      />
    </div>
  );
}

/** What a reflection is taken off: nothing to set before it is seen. */
export function ReflectionValues({ photo }: Change<AroundFill>) {
  const t = useT();
  return (
    <div className="grid grid-cols-1 gap-2">
      <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
        {t(
          'For what a window shows over the scene. Select it with a little room; how much is taken off is set after.',
        )}
      </p>
      <FillsWhat photo={photo} />
    </div>
  );
}

/** The same, and the model where it isn't on this device yet. */
export function ModelValues(props: Change<AroundFill>) {
  return (
    <div className="grid grid-cols-1 gap-2">
      <ModelsCard items={itemsOf('erase')} words={THINGS.erase.model} />
      <AroundValues {...props} />
    </div>
  );
}
