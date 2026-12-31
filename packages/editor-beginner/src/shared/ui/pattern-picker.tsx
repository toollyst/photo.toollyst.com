'use client';

import type { Step } from '@photo/doc';
import {
  assetBlob,
  ColorButton,
  fillWithPictureFile,
  layerFrame,
  msg,
  type Photo,
  pickPicture,
  useT,
} from '@photo/editor';
import {
  getLayerSpec,
  PATTERNS,
  type PatternName,
  patternTile,
} from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import { IconButton } from '@photo/ui-fields';
import { ImageIcon, PencilIcon, ShapesIcon } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';

import type { LayerValues } from '../model/layer-values';
import { editPattern, patternBounds } from '../model/tools/pattern-edit';
import { usePatternPictures } from '../model/tools/pattern-pictures';

/** A built-in pattern as a mask: a few repeats over a tile, in the words' color. */
const masks = new Map<PatternName, string>();
function maskOf(name: PatternName): string {
  const kept = masks.get(name);
  if (kept) return kept;
  const { width, height, data } = patternTile(
    name,
    32,
    '#000000',
    'transparent',
  );
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas
    .getContext('2d')
    ?.putImageData(
      new ImageData(new Uint8ClampedArray(data), width, height),
      0,
      0,
    );
  const url = `url(${canvas.toDataURL()})`;
  masks.set(name, url);
  return url;
}

function BuiltIn({ name }: { name: PatternName }) {
  const mask = maskOf(name);
  return (
    <span
      aria-hidden="true"
      className="size-full bg-current"
      style={{ maskImage: mask, maskSize: '16px 16px' }}
    />
  );
}

const TILE =
  'relative size-10 shrink-0 overflow-hidden rounded-lg p-0 text-muted-foreground ring-1 ring-border ring-inset aria-pressed:text-foreground aria-pressed:shadow-[0_0_0_2px_var(--card),0_0_0_3.5px_var(--brand)] pointer-coarse:size-11';

function Tile({
  label,
  pressed,
  onClick,
  children,
  ...data
}: {
  label: string;
  pressed: boolean;
  onClick: () => void;
  children: ReactNode;
  'data-pattern': string;
}) {
  return (
    <IconButton
      {...data}
      label={label}
      aria-pressed={pressed}
      onClick={onClick}
      icon={children}
      className={TILE}
    />
  );
}

const Picture = ({ url }: { url: string }) => (
  // biome-ignore lint/performance/noImgElement: a picture made here, by its blob
  <img
    src={url}
    alt=""
    draggable={false}
    className="size-full bg-white object-contain"
  />
);

/** The picture file a fill repeats. */
function useAssetUrl(id: string): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    const blob = id ? assetBlob(id) : null;
    if (!blob) return setUrl(null);
    const made = URL.createObjectURL(blob);
    setUrl(made);
    return () => URL.revokeObjectURL(made);
  }, [id]);
  return url;
}

const optionLabel = (name: string): string => {
  const spec = getLayerSpec('shape')?.props.fillPattern;
  return spec?.type === 'select'
    ? (spec.options.find(({ value }) => value === name)?.label ?? name)
    : name;
};

/** What the picker shows of a fill's values, the color with it: the form leaves them out. */
export const PATTERN_KEYS = ['fillPattern'] as const;

type PatternValues = Record<string, unknown>;

/** Those there are and those made in this photo, one of them picked. */
export function PatternTiles({
  photo,
  values,
  onPick,
  children,
}: {
  photo: Photo;
  /** A fill's: `fillPattern`, and which layer's one made here is. */
  values: PatternValues;
  onPick: (values: PatternValues) => void;
  children?: ReactNode;
}) {
  const t = useT();
  const made = usePatternPictures(photo);
  const now = String(values.fillPattern);
  const art = now === 'art' ? String(values.fillPatternArt) : null;
  const pickMade = async (id: string) => {
    // As large as it was drawn, until it is sized here.
    const bounds = art === null ? await patternBounds(photo, id) : null;
    const { width, height } = layerFrame(photo);
    onPick({
      fillPattern: 'art',
      fillPatternArt: id,
      ...(bounds
        ? {
            fillPatternSize:
              Math.round((1000 * bounds.width) / Math.min(width, height)) / 10,
          }
        : {}),
    });
  };
  return (
    <div
      role="toolbar"
      aria-label={t('Pattern')}
      className="flex flex-wrap gap-1.5 p-1"
    >
      {PATTERNS.map((name) => (
        <Tile
          key={name}
          data-pattern={name}
          label={t(optionLabel(name))}
          pressed={now === name}
          onClick={() => onPick({ fillPattern: name })}
        >
          <BuiltIn name={name} />
        </Tile>
      ))}
      {made.map(({ id, name, url }) => (
        <Tile
          key={id}
          data-pattern={id}
          label={t(name)}
          pressed={art === id}
          onClick={() => void pickMade(id)}
        >
          {url ? <Picture url={url} /> : <ShapesIcon className="size-4" />}
        </Tile>
      ))}
      {children}
    </div>
  );
}

/** Whether a pattern is drawn in the fill's color, as those there are. */
export const isPatternColored = (values: PatternValues) =>
  (PATTERNS as readonly unknown[]).includes(values.fillPattern);

/**
 * Which pattern a shape or a path is filled with: those there are, those
 * made in this photo, or a picture file; its color, or the way to change
 * what it repeats.
 */
export function PatternPicker({
  photo,
  step,
  layer,
}: {
  photo: Photo;
  step: Step;
  layer: LayerValues;
}) {
  const t = useT();
  const { values, set } = layer;
  const made = usePatternPictures(photo);
  const now = String(values.fillPattern);
  const art = now === 'art' ? String(values.fillPatternArt) : null;
  const picture = useAssetUrl(String(values.fillPatternImage ?? ''));
  const own = made.find(({ id }) => id === art);
  const pickFile = async () => {
    const file = await pickPicture();
    if (file) await fillWithPictureFile(photo, [step.id], file, file.name);
  };
  return (
    <div className="grid grid-cols-1 gap-2">
      <PatternTiles photo={photo} values={values} onPick={set}>
        {picture ? (
          <Tile
            data-pattern="image"
            label={t('Picture')}
            pressed={now === 'image'}
            onClick={() => set({ fillPattern: 'image' })}
          >
            <Picture url={picture} />
          </Tile>
        ) : null}
      </PatternTiles>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          data-pattern-file
          onClick={() => void pickFile()}
          className="h-9 gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
        >
          <ImageIcon className="size-4 text-muted-foreground" />
          {t(FILE)}
        </Button>
        {own ? (
          <Button
            variant="outline"
            data-edit-pattern
            onClick={() => editPattern(photo.id, own.id, step.id)}
            className="h-9 gap-2 rounded-lg px-2.5 text-(length:--text-ui) font-normal pointer-coarse:h-11"
          >
            <PencilIcon className="size-4 text-muted-foreground" />
            {t('Edit pattern')}
          </Button>
        ) : null}
        {isPatternColored(values) ? (
          <ColorButton
            label={t('Fill color')}
            value={String(values.fill)}
            alpha
            place={{ stepId: step.id, at: 'fill' }}
            onChange={(fill) => set({ fill })}
          />
        ) : null}
      </div>
    </div>
  );
}

const FILE = msg('Picture file…');
