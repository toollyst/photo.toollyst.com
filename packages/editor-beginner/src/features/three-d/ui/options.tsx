'use client';

import { type ArtPlace, artworkFor, layArt, type Step } from '@photo/doc';
import {
  ColorButton,
  cn,
  layerFrame,
  msg,
  type Photo,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { extrudedSides, getLayerSpec, layerKindOf } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { Switch } from '@photo/ui/components/switch';
import { IconButton } from '@photo/ui-fields';
import { ChevronDownIcon, SquareDashedIcon, XIcon } from 'lucide-react';
import { type ReactNode, useId } from 'react';

import {
  type LayerValues,
  selectedLayer,
} from '../../../shared/model/layer-values';
import { BarChip } from '../../../shared/ui/glass';
import { ValueLine } from '../../../shared/ui/px-slider';
import { Says } from '../../../shared/ui/ways';
import { DIRECTIONS, sameTurn } from '../model/directions';
import {
  KINDS,
  kindOf,
  makeSolid,
  propsOfStep,
  putTurn,
  type SolidKind,
  solidStep,
  turnOf,
} from '../model/solid';
import { LightBall } from './light-ball';
import { CubePicture, KindPicture } from './pictures';

const KIND_NAMES: Readonly<Record<SolidKind, string>> = {
  plane: msg('Plane'),
  extrude: msg('Extrude'),
  revolve: msg('Revolve'),
  inflate: msg('Inflate'),
};

const KIND_SAYS: Readonly<Record<SolidKind, string>> = {
  plane: msg('Flat, turned in space.'),
  extrude: msg('Drawn out to a depth, like cut letters or a box.'),
  revolve: msg('Turned round its left edge, like a vase of its outline.'),
  inflate: msg('Puffed up from its edge, like a balloon.'),
};

const TILE =
  'flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg py-1.5 text-2xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-accent aria-pressed:text-foreground';

function useSolid(photoId: string) {
  const photo = usePhotoStore((s) => s.photos[photoId]);
  const step = photo && solidStep(photo);
  return photo && step ? { photo, step } : null;
}

/** What it is made: nothing 3D, or one of the kinds, each as it would look. */
function Kinds({
  photo,
  step,
  side,
  named = false,
}: {
  photo: Photo;
  step: Step;
  side: number;
  named?: boolean;
}) {
  const t = useT();
  const now = kindOf(step);
  const own = named
    ? 'min-h-16'
    : 'size-10 shrink-0 p-0 pointer-coarse:size-11';
  return (
    <>
      <button
        type="button"
        data-solid-kind="none"
        aria-label={t('Not 3D')}
        aria-pressed={!now}
        onClick={() => now && void makeSolid(photo, step, null)}
        className={cn(TILE, own)}
      >
        <span
          aria-hidden="true"
          style={{ width: side, height: side }}
          className="grid place-items-center"
        >
          <SquareDashedIcon className="size-5" />
        </span>
        {named ? (
          <span className="whitespace-nowrap">{t('Not 3D')}</span>
        ) : null}
      </button>
      {KINDS.map((kind) => (
        <button
          key={kind}
          type="button"
          data-solid-kind={kind}
          aria-label={t(KIND_NAMES[kind])}
          aria-pressed={now === kind}
          onClick={() => now !== kind && void makeSolid(photo, step, kind)}
          className={cn(TILE, own)}
        >
          <KindPicture photo={photo} step={step} kind={kind} side={side} />
          {named ? (
            <span className="whitespace-nowrap">{t(KIND_NAMES[kind])}</span>
          ) : null}
        </button>
      ))}
    </>
  );
}

/** One of its numbers, named and bounded as the layer has it. `fine`: small ones have most of the slider. */
function Num({
  layer,
  prop,
  name,
  fine = false,
}: {
  layer: LayerValues;
  prop: string;
  name?: string;
  fine?: boolean;
}) {
  const t = useT();
  const id = useId();
  const spec = getLayerSpec('shape')?.props[prop];
  if (spec?.type !== 'number') return null;
  const most = spec.sliderMax ?? spec.max;
  const least = Math.max(0, spec.min);
  const value = Number(layer.values[prop] ?? spec.default);
  const tidy = (to: number) =>
    fine && to < 10 ? Math.round(to * 10) / 10 : Math.round(to);
  return (
    <ValueLine
      id={`${id}-${prop}`}
      name={t(name ?? spec.label)}
      value={Math.round(value * 100) / 100}
      unit={spec.unit}
      least={spec.min}
      most={spec.max}
      both={spec.min < 0}
      toSlider={(to) => {
        const at = to / most;
        return fine ? Math.sqrt(Math.max(0, at)) : at;
      }}
      fromSlider={(at) =>
        Math.max(least && spec.min, tidy((fine ? at * at : at) * most))
      }
      onChange={(to) => layer.set({ [prop]: to })}
      of={layer}
      keys={[prop]}
    />
  );
}

/** A switch of its values. */
function Flag({
  layer,
  prop,
  name,
}: {
  layer: LayerValues;
  prop: string;
  name: string;
}) {
  const id = useId();
  return (
    <div className="flex h-9 items-center gap-2 pointer-coarse:h-11">
      <label
        htmlFor={id}
        className="min-w-0 flex-1 text-(length:--text-ui) whitespace-nowrap"
      >
        {name}
      </label>
      <Switch
        id={id}
        checked={layer.values[prop] === true}
        onCheckedChange={(on) => layer.set({ [prop]: on })}
      />
    </div>
  );
}

const Group = ({ name, children }: { name: string; children: ReactNode }) => (
  <section aria-label={name} className="grid grid-cols-1">
    <h3 className="m-0 flex h-9 items-center text-xs font-medium whitespace-nowrap">
      {name}
    </h3>
    {children}
  </section>
);

/** The ways a value goes, by name, one of them on. */
function Choices({
  layer,
  prop,
  label,
}: {
  layer: LayerValues;
  prop: string;
  label: string;
}) {
  const t = useT();
  const spec = getLayerSpec('shape')?.props[prop];
  if (spec?.type !== 'select') return null;
  return (
    <fieldset
      aria-label={label}
      className="m-0 -ml-2.5 flex min-w-0 flex-wrap border-0 p-0"
    >
      {spec.options.map(({ value, label: name }) => (
        <BarChip
          key={value}
          data-choice={value}
          pressed={layer.values[prop] === value}
          onClick={() => layer.set({ [prop]: value })}
        >
          {t(name)}
        </BarChip>
      ))}
    </fieldset>
  );
}

const ART_NAMES: Readonly<Record<ArtPlace, string>> = {
  front: msg('On its front'),
  side: msg('On a side'),
};

/** The layer laid on it at a place: picked from the photo's own, and taken off again. */
function ArtLine({
  photo,
  step,
  place,
}: {
  photo: Photo;
  step: Step;
  place: ArtPlace;
}) {
  const t = useT();
  const now = String(
    step.values[place === 'front' ? 'threeDArt' : 'threeDSideArt'] ?? '',
  );
  const layers = artworkFor(photo, step.id);
  const name = layers.find(({ id }) => id === now)?.name;
  const put = (id: string | null) =>
    usePhotoStore
      .getState()
      .edit(photo.id, (doc) => layArt(doc, step.id, place, id));
  const where =
    place === 'front' && kindOf(step) === 'revolve'
      ? msg('Round it')
      : ART_NAMES[place];
  return (
    <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
      <span className="min-w-24 shrink-0 text-(length:--text-ui) whitespace-nowrap">
        {t(where)}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger
          data-art-at={place}
          aria-label={`${t(where)}, ${now ? t(name ?? 'Layer') : t('Nothing')}`}
          className="flex min-h-8 min-w-0 flex-1 items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-left text-(length:--text-ui) outline-none focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
        >
          <span
            className={cn(
              'min-w-0 flex-1 [overflow-wrap:anywhere]',
              !now && 'text-muted-foreground',
            )}
          >
            {now ? t(name ?? 'Layer') : t('Pick a layer')}
          </span>
          <ChevronDownIcon className="size-3.5 shrink-0 text-muted-foreground" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-80 w-56">
          {layers.length ? (
            <DropdownMenuRadioGroup value={now} onValueChange={put}>
              {layers.map((each) => (
                <DropdownMenuRadioItem
                  key={each.id}
                  value={each.id}
                  closeOnClick
                  className="[overflow-wrap:anywhere] pointer-coarse:min-h-11"
                >
                  {t(each.name)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          ) : (
            <DropdownMenuItem disabled className="whitespace-normal">
              {t('Nothing else on the photo: add a picture or a text first.')}
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <IconButton
        label={t('Take it off: {name}', { name: t(where) })}
        disabled={!now}
        onClick={() => put(null)}
        icon={<XIcon className="size-4" />}
        className={cn(
          'size-7 shrink-0 pointer-coarse:size-11',
          !now && 'invisible',
        )}
      />
    </div>
  );
}

/** What of its form a kind has. */
function Form({ layer, kind }: { layer: LayerValues; kind: SolidKind }) {
  const t = useT();
  if (kind === 'extrude') {
    return (
      <>
        <Num layer={layer} prop="threeDDepth" fine />
        <Num layer={layer} prop="threeDTwist" />
        <Num layer={layer} prop="threeDTaper" />
        <Group name={t('Bevel')}>
          <Choices layer={layer} prop="threeDBevel" label={t('Bevel')} />
          {layer.values.threeDBevel && layer.values.threeDBevel !== 'none' ? (
            <>
              <Num layer={layer} prop="threeDBevelWidth" fine />
              <Num layer={layer} prop="threeDBevelHeight" fine />
            </>
          ) : null}
        </Group>
      </>
    );
  }
  if (kind === 'revolve') {
    return (
      <>
        <Num layer={layer} prop="threeDRevolve" />
        <Num layer={layer} prop="threeDOffset" fine />
      </>
    );
  }
  if (kind === 'inflate') {
    return (
      <>
        <Num layer={layer} prop="threeDDepth" fine />
        <Num layer={layer} prop="threeDVolume" />
        <Flag
          layer={layer}
          prop="threeDBothSides"
          name={t('Inflate both sides')}
        />
      </>
    );
  }
  return null;
}

/** How many sides it has that a layer can lie on. */
function sidesOn(photo: Photo, step: Step) {
  const spec = getLayerSpec(layerKindOf(step.toolId) ?? '');
  return spec ? extrudedSides(spec, propsOfStep(step), layerFrame(photo)) : 0;
}

/** What it is made, how it is turned and lit, and what is laid on it. */
export function SolidOptions({ photoId }: { photoId: string }) {
  const t = useT();
  const solid = useSolid(photoId);
  if (!solid) return null;
  const { photo, step } = solid;
  const kind = kindOf(step);
  const isText = step.toolId === 'layer:text';
  return (
    <div className="grid grid-cols-1 gap-2 pr-6 pointer-coarse:pr-11">
      <fieldset
        aria-label={t('3D')}
        className="m-0 grid min-w-0 grid-cols-5 border-0 p-0"
      >
        <Kinds photo={photo} step={step} side={40} named />
      </fieldset>
      <Says>
        {isText
          ? t(
              'The text becomes shapes: its words can’t be changed after. Undo brings it back.',
            )
          : kind
            ? t(KIND_SAYS[kind])
            : t('Pick what it becomes.')}
      </Says>
      {kind ? <Values photo={photo} step={step} kind={kind} /> : null}
    </div>
  );
}

function Values({
  photo,
  step,
  kind,
}: {
  photo: Photo;
  step: Step;
  kind: SolidKind;
}) {
  const t = useT();
  const layer = selectedLayer(photo, step);
  const now = turnOf(layer.values);
  const walls =
    kind === 'extrude' && layer.values.threeDSideArt ? sidesOn(photo, step) : 0;
  return (
    <>
      <div className="grid grid-cols-1">
        <Form layer={layer} kind={kind} />
      </div>
      <Group name={t('Seen from')}>
        <Says>{t('Or drag it on the photo; the ring spins it.')}</Says>
        <fieldset
          aria-label={t('Seen from')}
          className="m-0 grid min-w-0 grid-cols-4 justify-items-center border-0 p-0 pt-1"
        >
          {DIRECTIONS.map(({ name, turn }) => (
            <IconButton
              key={name}
              data-direction={name}
              label={t(name)}
              aria-pressed={sameTurn(now, turn)}
              onClick={() => putTurn(photo.id, step.id, turn)}
              icon={<CubePicture turn={turn} />}
              className="size-10 rounded-lg text-muted-foreground hover:text-foreground aria-pressed:bg-accent aria-pressed:text-foreground pointer-coarse:size-11"
            />
          ))}
        </fieldset>
        <Num layer={layer} prop="threeDPerspective" />
      </Group>
      <Group name={t('Light')}>
        <div className="flex items-center gap-3">
          <LightBall layer={layer} />
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-1">
            <Says>{t('Drag the spot to where the light comes from.')}</Says>
            <div className="flex items-center gap-2">
              <ColorButton
                label={t('Shading color')}
                value={String(layer.values.threeDShade ?? '#000000')}
                onChange={(to) => layer.set({ threeDShade: to })}
              />
              <span
                aria-hidden="true"
                className="text-(length:--text-ui) whitespace-nowrap"
              >
                {t('Shading color')}
              </span>
            </div>
          </div>
        </div>
        <Num layer={layer} prop="threeDIntensity" />
        <Num layer={layer} prop="threeDAmbient" />
        <Num layer={layer} prop="threeDHighlight" />
      </Group>
      <Group name={t('Laid on it')}>
        <ArtLine photo={photo} step={step} place="front" />
        {layer.values.threeDArt ? (
          <>
            <Num layer={layer} prop="threeDArtScale" />
            <Num layer={layer} prop="threeDArtX" />
            <Num layer={layer} prop="threeDArtY" />
          </>
        ) : null}
        {kind === 'extrude' ? (
          <ArtLine photo={photo} step={step} place="side" />
        ) : null}
        {walls ? (
          <>
            {walls > 1 ? (
              <div className="flex min-h-9 items-center gap-2 pointer-coarse:min-h-11">
                <span className="min-w-24 shrink-0 text-(length:--text-ui) whitespace-nowrap">
                  {t('Which side')}
                </span>
                <BarChip
                  data-next-side
                  onClick={() =>
                    layer.set({
                      threeDSide:
                        (Number(layer.values.threeDSide ?? 1) % walls) + 1,
                    })
                  }
                >
                  {t('Next side')}
                </BarChip>
              </div>
            ) : null}
            <Num layer={layer} prop="threeDSideScale" />
          </>
        ) : null}
      </Group>
    </>
  );
}

/** What it is made, in a phone's row. */
export function SolidRow({ photoId }: { photoId: string }) {
  const solid = useSolid(photoId);
  return solid ? (
    <Kinds photo={solid.photo} step={solid.step} side={32} />
  ) : null;
}
