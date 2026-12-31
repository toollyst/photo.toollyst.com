'use client';

import {
  type CalcSource,
  calculations,
  channelView,
  nameWords,
} from '@photo/doc';
import {
  calculate,
  cn,
  deleteChannel,
  msg,
  type Photo,
  renameChannel,
  saveSelection,
  translate,
  useT,
} from '@photo/editor';
import { CALC_BLENDS, type CalcBlend, getLayerSpec } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  NativeSelect,
  NativeSelectOption,
} from '@photo/ui/components/native-select';
import { toast } from '@photo/ui/components/toast';
import {
  BlendIcon,
  EllipsisIcon,
  PencilIcon,
  PlusIcon,
  RefreshCwIcon,
  SquareDashedIcon,
  SquaresUniteIcon,
  Trash2Icon,
} from 'lucide-react';
import { type MouseEvent, useEffect, useId, useState } from 'react';

import type { FeatureScreen } from '../../../shared/lib/feature-forms';
import {
  type Shown,
  useVersionPicture,
} from '../../../shared/lib/use/use-version-picture';
import { BarChip, BarTile } from '../../../shared/ui/glass';
import { NameField } from '../../../shared/ui/name-field';
import { ValueLine } from '../../../shared/ui/px-slider';
import { VersionPicture } from '../../../shared/ui/version-picture';
import { useAreaTools } from '../model/options';
import {
  changeBy,
  keepSelection,
  type Light,
  lookAtSaved,
  selectLight,
  selectSaved,
} from '../model/saved';
import { ChangeButtons } from './change-buttons';

/** The pixels of a row's picture: twice what it shows. */
const SIDE = 96;

const LIGHTS: readonly { id: Light; name: string }[] = [
  { id: 'luminosity', name: msg('How light it is') },
  { id: 'red', name: msg('How red it is') },
  { id: 'green', name: msg('How green it is') },
  { id: 'blue', name: msg('How blue it is') },
];

/** What is selected, white on black; a sign while it isn't there, or where only a model could tell. */
function Mask({
  photo,
  shown,
  className,
}: {
  photo: Photo;
  shown: Shown;
  className?: string;
}) {
  const { picture } = useVersionPicture(photo, shown, SIDE);
  return (
    <span
      className={cn(
        'grid size-9 shrink-0 place-items-center overflow-hidden rounded-md bg-black',
        className,
      )}
    >
      {picture ? (
        <VersionPicture picture={picture} className="object-cover" />
      ) : (
        <SquareDashedIcon className="size-4 text-white/60" />
      )}
    </span>
  );
}

const viewOf = (id: string): Shown => ({
  id,
  make: (photo) => channelView(photo, id),
});

/** One that a press selects, its picture on the stage while the mouse or the keys are on it. */
function Pick({
  photo,
  id,
  name,
  onPick,
}: {
  photo: Photo;
  id: string;
  name: string;
  onPick: (event: MouseEvent) => void;
}) {
  return (
    <button
      type="button"
      data-pick-saved={id}
      onClick={(event) => {
        lookAtSaved(photo, null);
        onPick(event);
      }}
      onPointerEnter={(event) =>
        event.pointerType === 'mouse' && lookAtSaved(photo, id)
      }
      onPointerLeave={() => lookAtSaved(photo, null)}
      onFocus={(event) =>
        event.currentTarget.matches(':focus-visible') && lookAtSaved(photo, id)
      }
      onBlur={() => lookAtSaved(photo, null)}
      className="flex min-h-10 min-w-0 flex-1 items-center gap-2 rounded-lg px-1 text-left text-(length:--text-ui) outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:min-h-11"
    >
      <Mask photo={photo} shown={viewOf(id)} />
      <span className="min-w-0 [overflow-wrap:anywhere]">{name}</span>
    </button>
  );
}

function SavedMenu({
  photo,
  id,
  name,
  onRename,
}: {
  photo: Photo;
  id: string;
  name: string;
  onRename: () => void;
}) {
  const t = useT();
  const none = !photo.area;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarTile
            label={t('More about {name}', { name })}
            icon={<EllipsisIcon className="size-3.5" />}
            className="size-9 shrink-0 pointer-coarse:size-11"
          />
        }
      />
      <DropdownMenuContent
        align="end"
        className="w-max whitespace-nowrap pointer-coarse:**:[[role^=menuitem]]:min-h-11"
      >
        <DropdownMenuItem
          disabled={none}
          onClick={() => saveSelection(photo.id, { into: id })}
        >
          <RefreshCwIcon />
          {t('Make it what is selected now')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={none}
          onClick={() => saveSelection(photo.id, { into: id, change: 'add' })}
        >
          <SquaresUniteIcon />
          {t('Add what is selected to it')}
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onRename}>
          <PencilIcon />
          {t('Rename')}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onClick={() => deleteChannel(photo.id, id)}
        >
          <Trash2Icon />
          {t('Delete')}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type Side = { of: string; invert: boolean };

/** One of the two mixed: what it is, and whether what it isn't is meant. */
function SideOf({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: Side;
  options: readonly { id: string; name: string }[];
  onChange: (value: Side) => void;
}) {
  const t = useT();
  return (
    <div className="flex items-center gap-1">
      <NativeSelect
        size="sm"
        aria-label={label}
        value={value.of}
        onChange={(event) => onChange({ ...value, of: event.target.value })}
        className="w-full pointer-coarse:[&>select]:h-11!"
      >
        {options.map(({ id, name }) => (
          <NativeSelectOption key={id} value={id}>
            {name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <BarChip
        pressed={value.invert}
        aria-label={t('{name}: the other way round', { name: label })}
        onClick={() => onChange({ ...value, invert: !value.invert })}
        className="shrink-0"
      >
        {t('Inverted')}
      </BarChip>
    </div>
  );
}

const SELECTION = 'selection';

const sourceOf = ({ of, invert }: Side): CalcSource => ({
  ...(of === SELECTION
    ? { selection: true as const }
    : LIGHTS.some(({ id }) => id === of)
      ? { channel: of as Light }
      : { saved: of }),
  invert,
});

/** What the ways two are mixed by are called: as the blend modes of layers they are. */
const BLEND_NAMES: Readonly<Record<string, string>> = Object.fromEntries(
  (() => {
    const blend = getLayerSpec('fill')?.props.blend;
    const named =
      blend?.type === 'select'
        ? blend.options.map(
            ({ value, label }) => [String(value), label] as const,
          )
        : [];
    const of = new Map<string, string>(named);
    return CALC_BLENDS.map((each) => [
      each,
      of.get(
        each === 'normal'
          ? 'source-over'
          : each === 'add'
            ? 'linear-dodge'
            : each,
      ) ?? each,
    ]);
  })(),
);

/** Two of them made one: how much light of one is on the other, as layers are blended. */
function MixTwo({
  photo,
  onKept,
}: {
  photo: Photo;
  onKept: (id: string) => void;
}) {
  const t = useT();
  const strength = useId();
  const options = [
    ...(photo.area ? [{ id: SELECTION, name: t('What is selected') }] : []),
    ...(photo.channels ?? []).map(({ id, name }) => ({
      id,
      name: nameWords(name, t),
    })),
    ...LIGHTS.map(({ id, name }) => ({ id, name: t(name) })),
  ];
  const [one, setOne] = useState<Side>({ of: options[0].id, invert: false });
  const [two, setTwo] = useState<Side>({
    of: (options[1] ?? options[0]).id,
    invert: false,
  });
  const [blend, setBlend] = useState<CalcBlend>('multiply');
  const [opacity, setOpacity] = useState(100);
  // One that is gone since: the first there is.
  const there = (side: Side) =>
    options.some(({ id }) => id === side.of)
      ? side
      : { ...side, of: options[0].id };
  const mix = {
    source: sourceOf(there(one)),
    onto: sourceOf(there(two)),
    blend,
    opacity,
  };
  const shown: Shown = {
    id: JSON.stringify(mix),
    make: (now) => {
      const made = calculations(now, mix);
      return (
        (made?.channels &&
          typeof made.result === 'string' &&
          channelView({ ...now, channels: made.channels }, made.result)) ||
        null
      );
    },
  };
  return (
    <div data-mix className="grid grid-cols-1 gap-2 pt-1">
      <SideOf
        label={t('The first')}
        value={there(one)}
        options={options}
        onChange={setOne}
      />
      <NativeSelect
        size="sm"
        aria-label={t('How they are mixed')}
        value={blend}
        onChange={(event) => setBlend(event.target.value as CalcBlend)}
        className="w-full pointer-coarse:[&>select]:h-11!"
      >
        {CALC_BLENDS.map((each) => (
          <NativeSelectOption key={each} value={each}>
            {t(BLEND_NAMES[each])}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <SideOf
        label={t('The second')}
        value={there(two)}
        options={options}
        onChange={setTwo}
      />
      <ValueLine
        id={strength}
        name={t('How much')}
        unit="%"
        value={opacity}
        least={0}
        most={100}
        toSlider={(at) => at / 100}
        fromSlider={(at) => Math.round(at * 100)}
        onChange={setOpacity}
      />
      <div className="flex items-center gap-1">
        <Mask photo={photo} shown={shown} className="mr-1 size-12" />
        <BarChip
          onClick={() => calculate(photo.id, { ...mix, into: 'selection' })}
          className="bg-foreground/5 text-foreground"
        >
          {t('Select it')}
        </BarChip>
        <BarChip
          onClick={() => {
            const id = calculate(photo.id, mix);
            if (typeof id === 'string') onKept(id);
          }}
        >
          {t('Keep it')}
        </BarChip>
      </div>
    </div>
  );
}

/**
 * The selections kept by name, to select again: in place of what is
 * selected, added to it, taken from it or crossed with it; those the
 * picture's light and colors make; and two of them mixed into one.
 */
function SavedScreen({ photo }: { photo: Photo }) {
  const t = useT();
  const { id: photoId, channels = [] } = photo;
  const set = useAreaTools((s) => s.change);
  const [naming, setNaming] = useState<string | null>(null);
  const [mixing, setMixing] = useState(false);
  useEffect(() => () => lookAtSaved(photo, null), [photo]);
  const keep = () => {
    const id = keepSelection(photoId);
    if (id) return setNaming(id);
    toast.add({
      type: 'info',
      title: translate('No room for another selection'),
      description: translate('Delete one that is kept, or save into it.'),
    });
  };
  return (
    <section
      aria-label={t('Saved selections')}
      className="grid grid-cols-1 gap-3"
    >
      <div className="grid grid-cols-1 gap-1.5">
        <BarChip
          disabled={!photo.area}
          onClick={keep}
          className="justify-self-start bg-foreground/5 text-foreground"
        >
          <PlusIcon className="size-4" />
          {t('Keep what is selected')}
        </BarChip>
        {photo.area ? <ChangeButtons photoId={photoId} /> : null}
      </div>
      {channels.length ? (
        <ul className="m-0 grid list-none grid-cols-1 gap-0.5 p-0">
          {channels.map(({ id, ...channel }) => {
            const name = nameWords(channel.name, t);
            return (
              <li key={id} data-saved={id} className="flex items-center gap-1">
                {naming === id ? (
                  <span className="flex min-h-10 min-w-0 flex-1 items-center gap-2 px-1 pointer-coarse:min-h-11">
                    <Mask photo={photo} shown={viewOf(id)} />
                    <NameField
                      label={t('Name')}
                      value={name}
                      onChange={(next) => renameChannel(photoId, id, next)}
                      onDone={() => setNaming(null)}
                    />
                  </span>
                ) : (
                  <Pick
                    photo={photo}
                    id={id}
                    name={name}
                    onPick={(event) =>
                      selectSaved(photoId, id, changeBy(photo, event, set))
                    }
                  />
                )}
                <SavedMenu
                  photo={photo}
                  id={id}
                  name={name}
                  onRename={() => setNaming(id)}
                />
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="m-0 text-xs text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Select a part of the photo and keep it here, to select it again.',
          )}
        </p>
      )}
      <div className="grid grid-cols-1 gap-0.5">
        <h3 className="m-0 flex h-8 items-center text-xs font-medium whitespace-nowrap">
          {t('By the photo’s light')}
        </h3>
        {LIGHTS.map(({ id, name }) => (
          <Pick
            key={id}
            photo={photo}
            id={id}
            name={t(name)}
            onPick={(event) =>
              selectLight(photoId, id, changeBy(photo, event, set))
            }
          />
        ))}
      </div>
      <div className="grid grid-cols-1">
        <BarChip
          pressed={mixing}
          aria-expanded={mixing}
          onClick={() => setMixing(!mixing)}
          className="justify-self-start"
        >
          <BlendIcon className="size-4" />
          {t('Mix two into one')}
        </BarChip>
        {mixing ? <MixTwo photo={photo} onKept={setNaming} /> : null}
      </div>
    </section>
  );
}

export const savedScreen: FeatureScreen = {
  id: 'saved-selections',
  Screen: SavedScreen,
};
