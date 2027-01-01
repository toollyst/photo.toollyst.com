'use client';

import {
  EFFECT_ORDER,
  type LayerEffect,
  layerEffects,
  litEffects,
} from '@photo/doc';
import { layerFrame, type Photo, usePhotoStore, useT } from '@photo/editor';
import type { StyleEffect } from '@photo/engine';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import {
  ClipboardPasteIcon,
  CopyIcon,
  EllipsisIcon,
  EyeIcon,
  EyeOffIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react';

import { BarTile } from '../../../shared/ui/glass';
import { OrderList } from '../../../shared/ui/order-list';
import { effectForm } from '../lib/effects';
import {
  copyEffectsOf,
  doEffects,
  openEffect,
  useEffects,
} from '../model/effects';
import { EffectPicture, EffectRow } from './effect-row';
import { HowLaid } from './how-laid';

const TILE = 'size-9 shrink-0 pointer-coarse:size-11';

/** One more effect, by its picture and name. */
function AddEffect({ photo, id }: { photo: Photo; id: string }) {
  const t = useT();
  const add = (effect: StyleEffect) => {
    doEffects(photo.id, [id], { do: 'add', effect });
    openEffect({ photoId: photo.id, id, effect, at: 0 });
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarTile
            label={t('Add an effect')}
            icon={<PlusIcon className="size-4" />}
            className={TILE}
          />
        }
      />
      <DropdownMenuContent align="end" className="w-max">
        {EFFECT_ORDER.map((effect) => {
          const { d, name } = effectForm(effect);
          return (
            <DropdownMenuItem
              key={effect}
              data-add-effect={effect}
              onClick={() => add(effect)}
              className="pointer-coarse:min-h-11"
            >
              <EffectPicture d={d} />
              {t(name)}
            </DropdownMenuItem>
          );
        })}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What is done with all of a layer's effects, or of several layers'. */
function EffectsMenu({
  photo,
  ids,
  any,
  scales,
}: {
  photo: Photo;
  ids: readonly string[];
  /** There is one to copy and take away. */
  any: boolean;
  /** Whether they grow with the layer; none for several. */
  scales?: boolean;
}) {
  const t = useT();
  const copied = useEffects((s) => s.copied);
  const [id] = ids;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <BarTile
            label={t('Effects menu')}
            icon={<EllipsisIcon className="size-4" />}
            className={TILE}
          />
        }
      />
      <DropdownMenuContent
        align="end"
        className="w-max pointer-coarse:**:[[role^=menuitem]]:min-h-11"
      >
        {ids.length === 1 ? (
          <DropdownMenuItem
            disabled={!any}
            onClick={() => copyEffectsOf(photo, id)}
          >
            <CopyIcon />
            {t('Copy effects')}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem
          disabled={!copied}
          onClick={() =>
            copied && doEffects(photo.id, ids, { do: 'paste', effects: copied })
          }
        >
          <ClipboardPasteIcon />
          {t('Paste effects')}
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!any}
          onClick={() => {
            openEffect(null);
            doEffects(photo.id, ids, { do: 'clear' });
          }}
        >
          <Trash2Icon />
          {t('Remove all effects')}
        </DropdownMenuItem>
        {scales === undefined ? null : (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem
              checked={scales}
              disabled={!any}
              onCheckedChange={(next) =>
                doEffects(photo.id, ids, { do: 'scales', scales: next })
              }
            >
              {t('Grow with the layer')}
            </DropdownMenuCheckboxItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Effects of one kind, one after another: several are put in order. */
function OfKind({
  photo,
  id,
  holder,
  effects,
  one,
  together,
}: {
  photo: Photo;
  id: string;
  holder: string;
  effects: readonly LayerEffect[];
  one: number;
  together: number;
}) {
  const t = useT();
  const open = useEffects((s) => s.open);
  const [{ effect }] = effects;
  const name = t(effectForm(effect).name);
  return (
    <OrderList
      label={name}
      rows={effects.map((each) => ({
        name,
        row: (
          <EffectRow
            photo={photo}
            id={id}
            holder={holder}
            effect={each}
            opened={
              open?.photoId === photo.id &&
              open.id === id &&
              open.effect === effect &&
              open.at === each.at
            }
            one={one}
            together={together}
          />
        ),
      }))}
      onMove={(from, to) => {
        doEffects(photo.id, [id], { do: 'move', effect, at: from, to });
        openEffect(open && { photoId: photo.id, id, effect, at: to });
      }}
    />
  );
}

/**
 * The effects of a layer, by its id or a thing's on it: each a line to open,
 * hide and take away, one more by its picture; and under them how the layer
 * is laid on what is under it. Null for one that can have none. Its light
 * dragged on the photo is read here as it moves, while the rest of the
 * column stays as it was.
 */
export function EffectsPart({
  photo: given,
  id,
}: {
  photo: Photo;
  id: string;
}) {
  const t = useT();
  const photo = usePhotoStore((s) => s.photos[given.id]) ?? given;
  const effects = layerEffects(photo, id);
  if (!effects) return null;
  const { holder, list, hidden, scales } = effects;
  const { width, height } = layerFrame(photo);
  const one = 100 / Math.max(1, Math.min(width, height));
  const lit = litEffects(photo);
  const kinds = EFFECT_ORDER.flatMap((effect) => {
    const all = list.filter((each) => each.effect === effect);
    return all.length ? [all] : [];
  });
  const eye = hidden ? t('Show the effects') : t('Hide the effects');
  return (
    <section
      data-layer-effects=""
      aria-label={t('Layer effects')}
      className="border-t pr-6 pb-2 pointer-coarse:pr-11"
    >
      <div className="flex h-10 items-center gap-0.5 pointer-coarse:h-11">
        <h3 className="flex-1 text-xs font-medium whitespace-nowrap">
          {t('Layer effects')}
        </h3>
        {list.length ? (
          <BarTile
            label={eye}
            icon={
              hidden ? (
                <EyeOffIcon className="size-3.5" />
              ) : (
                <EyeIcon className="size-3.5" />
              )
            }
            onClick={() =>
              doEffects(photo.id, [id], { do: 'hide-all', hidden: !hidden })
            }
            className={TILE}
          />
        ) : null}
        <EffectsMenu
          photo={photo}
          ids={[id]}
          any={list.length > 0}
          scales={scales}
        />
        <AddEffect photo={photo} id={id} />
      </div>
      {holder && kinds.length ? (
        <div
          className={
            hidden
              ? 'grid grid-cols-1 gap-1 opacity-60'
              : 'grid grid-cols-1 gap-1'
          }
        >
          {kinds.map((all) => (
            <OfKind
              key={all[0].effect}
              photo={photo}
              id={id}
              holder={holder}
              effects={all}
              one={one}
              together={lit - 1}
            />
          ))}
        </div>
      ) : null}
      {holder ? <HowLaid photo={photo} holder={holder} /> : null}
    </section>
  );
}

/** Of several layers picked: what one had copied, put on them all, and theirs taken away. */
export function EffectsOfMany({
  photo,
  ids,
}: {
  photo: Photo;
  ids: readonly string[];
}) {
  const t = useT();
  const has = ids.map((id) => layerEffects(photo, id));
  if (!has.some(Boolean)) return null;
  return (
    <section
      data-layer-effects=""
      aria-label={t('Layer effects')}
      className="flex h-10 items-center border-t pr-6 pointer-coarse:h-11 pointer-coarse:pr-11"
    >
      <h3 className="flex-1 text-xs font-medium whitespace-nowrap">
        {t('Layer effects')}
      </h3>
      <EffectsMenu
        photo={photo}
        ids={ids}
        any={has.some((each) => each?.list.length)}
      />
    </section>
  );
}
