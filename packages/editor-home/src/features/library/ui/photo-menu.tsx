'use client';

import { COLOR_LABELS } from '@photo/doc';
import { cn, useKeyLabels, useStacksStore, useT } from '@photo/editor';
import {
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuShortcut,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
} from '@photo/ui/components/context-menu';
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from '@photo/ui/components/dropdown-menu';
import { LABELS, STAR_WORDS } from '../../../shared/lib/words';
import { askSearch } from '../../../shared/model/look';
import {
  LABEL_KEYS,
  LIBRARY_KEYS,
  markPhotos,
  RATING_KEYS,
} from '../../../shared/model/marks';
import {
  expandPicked,
  lookCloser,
  openPicked,
  removePicked,
  showing,
  stackPicked,
  unstackPicked,
} from '../model/actions';
import { pickAll } from '../model/library';

const CONTEXT = {
  Item: ContextMenuItem,
  Separator: ContextMenuSeparator,
  Shortcut: ContextMenuShortcut,
  Sub: ContextMenuSub,
  SubContent: ContextMenuSubContent,
  SubTrigger: ContextMenuSubTrigger,
};

const DROPDOWN = {
  Item: DropdownMenuItem,
  Separator: DropdownMenuSeparator,
  Shortcut: DropdownMenuShortcut,
  Sub: DropdownMenuSub,
  SubContent: DropdownMenuSubContent,
  SubTrigger: DropdownMenuSubTrigger,
};

/**
 * What can be done to photos, as a menu's items: on the photo pressed with
 * the other button, or on those picked, from the bar's ⋯.
 */
export function PhotoMenuItems({
  ids,
  kind,
}: {
  ids: readonly string[];
  kind: 'context' | 'dropdown';
}) {
  const t = useT();
  const keyOf = useKeyLabels();
  const stacks = useStacksStore((s) => s.stacks) ?? [];
  const menu = kind === 'context' ? CONTEXT : DROPDOWN;
  const { Item, Separator, Shortcut, Sub, SubContent, SubTrigger } = menu;
  const inStack = showing.list.filter(
    (photo) => photo.stack && ids.includes(photo.id),
  );
  const isOpen = inStack.some((photo) => photo.stack?.open);
  const line = (what: string, id: string) => (
    <>
      <span className="whitespace-nowrap">{what}</span>
      {/* A finger has no keys. */}
      <Shortcut className="pointer-coarse:hidden">{keyOf(id)}</Shortcut>
    </>
  );
  return (
    <>
      <Item onClick={() => void openPicked(ids)}>
        {ids.length > 1 ? t('Open together') : t('Open')}
      </Item>
      <Item onClick={() => lookCloser(ids)}>
        {line(t('Look closer'), LIBRARY_KEYS.look.id)}
      </Item>
      {kind === 'context' ? (
        <Item onClick={() => pickAll(ids)}>{t('Select')}</Item>
      ) : null}
      <Separator />
      <Sub>
        <SubTrigger>{t('Stars')}</SubTrigger>
        <SubContent>
          {STAR_WORDS.map((word, rating) => (
            <Item
              key={word}
              onClick={() => void markPhotos(ids, { rating: rating })}
            >
              {line(t(word), RATING_KEYS[rating].id)}
            </Item>
          ))}
        </SubContent>
      </Sub>
      <Sub>
        <SubTrigger>{t('Flag')}</SubTrigger>
        <SubContent>
          <Item onClick={() => void markPhotos(ids, { flag: 'pick' })}>
            {line(t('Pick'), LIBRARY_KEYS.pick.id)}
          </Item>
          <Item onClick={() => void markPhotos(ids, { flag: 'reject' })}>
            {line(t('Reject'), LIBRARY_KEYS.reject.id)}
          </Item>
          <Item onClick={() => void markPhotos(ids, { flag: null })}>
            {line(t('No flag'), LIBRARY_KEYS.unflag.id)}
          </Item>
        </SubContent>
      </Sub>
      <Sub>
        <SubTrigger>{t('Label')}</SubTrigger>
        <SubContent>
          {COLOR_LABELS.map((label) => (
            <Item
              key={label}
              onClick={() => void markPhotos(ids, { label: label })}
            >
              <span
                aria-hidden
                className={cn('size-2.5 rounded-full', LABELS[label].className)}
              />
              {line(
                t(LABELS[label].word),
                LABEL_KEYS.find((each) => each.label === label)?.command.id ??
                  '',
              )}
            </Item>
          ))}
        </SubContent>
      </Sub>
      <Separator />
      {ids.length > 1 ? (
        <Item onClick={() => void stackPicked(ids)}>
          {line(t('Stack'), LIBRARY_KEYS.stack.id)}
        </Item>
      ) : null}
      {inStack.length ? (
        <>
          <Item onClick={() => void expandPicked(ids)}>
            {line(
              isOpen ? t('Close the stack') : t('Open the stack'),
              LIBRARY_KEYS.expand.id,
            )}
          </Item>
          <Item onClick={() => void unstackPicked(ids)}>
            {line(t('Unstack'), LIBRARY_KEYS.unstack.id)}
          </Item>
        </>
      ) : null}
      {ids.length > 1 ? (
        <Item onClick={() => askSearch(ids)}>
          {line(t('Find photos to set aside'), '')}
        </Item>
      ) : null}
      {ids.length > 1 || inStack.length ? <Separator /> : null}
      <Item onClick={() => removePicked(ids, stacks)}>
        {line(t('Remove from Recent'), LIBRARY_KEYS.remove.id)}
      </Item>
    </>
  );
}
