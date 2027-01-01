'use client';

import { COLOR_LABELS, isHand } from '@photo/doc';
import {
  askExport,
  askLittle,
  askMerge,
  askMergeAgain,
  askPages,
  askPaste,
  askPhotosFile,
  askPlay,
  cn,
  copyEdits,
  mergedOf,
  openAsLayers,
  removeSmall,
  runKeepSmall,
  useCollectionsStore,
  useKeyLabels,
  useSmallStore,
  useStacksStore,
  useT,
} from '@photo/editor';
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
  kept,
  LABEL_KEYS,
  LIBRARY_KEYS,
  markPhotos,
  RATING_KEYS,
} from '../../../shared/model/marks';
import { placeBy } from '../lib/use-photo-drag';
import {
  duplicatePicked,
  expandPicked,
  lookCloser,
  openPicked,
  removeHere,
  removePicked,
  showing,
  stackPicked,
  unstackPicked,
} from '../model/actions';
import { askStack } from '../model/auto-stack';
import { askName, putIn, useHandCollection } from '../model/collections';
import { askDuplicates } from '../model/duplicates';
import { pickAll, pickNone } from '../model/library';
import { showPainter } from '../model/painter';
import { askRename } from '../model/rename';
import { askScans } from '../model/scan';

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
  const small = useSmallStore((s) => s.small);
  const collections = useCollectionsStore((s) => s.collections) ?? [];
  const here = useHandCollection();
  const inStack = showing.list.filter(
    (photo) => photo.stack && ids.includes(photo.id),
  );
  const merged = ids.length === 1 ? mergedOf(ids[0]) : null;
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
      {ids.length === 1 ? (
        <Item onClick={() => void copyEdits(ids[0])}>
          {line(t('Copy edits'), LIBRARY_KEYS.copy.id)}
        </Item>
      ) : null}
      <Item onClick={() => askPaste(ids)}>
        {line(t('Paste edits…'), LIBRARY_KEYS.paste.id)}
      </Item>
      <Item onClick={() => askLittle(ids)}>
        {line(t('Change a little…'), LIBRARY_KEYS.little.id)}
      </Item>
      <Item
        onClick={() => {
          pickNone();
          showPainter(true);
        }}
      >
        {line(t('Painter'), LIBRARY_KEYS.painter.id)}
      </Item>
      <Item onClick={() => askRename(ids)}>
        <span className="whitespace-nowrap">{t('Rename…')}</span>
      </Item>
      <Item onClick={() => void duplicatePicked(ids)}>
        <span className="whitespace-nowrap">{t('Duplicate')}</span>
      </Item>
      {ids.every((id) => small?.[id]) ? (
        <Item onClick={() => void kept(removeSmall(ids))}>
          <span className="whitespace-nowrap">
            {t('Remove the small copies')}
          </span>
        </Item>
      ) : (
        <Item onClick={() => void runKeepSmall(ids)}>
          <span className="whitespace-nowrap">{t('Keep small copies')}</span>
        </Item>
      )}
      <Item onClick={() => void askScans(ids)}>
        <span className="whitespace-nowrap">{t('Split a scan…')}</span>
      </Item>
      <Item onClick={() => askPlay(ids)}>
        <span className="whitespace-nowrap">{t('Play an action…')}</span>
      </Item>
      <Item onClick={() => askExport(ids)}>
        {line(t('Export…'), LIBRARY_KEYS.export.id)}
      </Item>
      <Item onClick={() => askPhotosFile(ids)}>
        <span className="whitespace-nowrap">{t('Export as a library…')}</span>
      </Item>
      <Item onClick={() => askPages(ids)}>
        {line(t('Print, book, slideshow…'), LIBRARY_KEYS.pages.id)}
      </Item>
      {ids.length > 1 ? (
        <Item onClick={() => askMerge(ids)}>
          {line(t('Merge photos…'), LIBRARY_KEYS.merge.id)}
        </Item>
      ) : null}
      {ids.length > 1 ? (
        <Item onClick={() => void openAsLayers(ids)}>
          <span className="whitespace-nowrap">
            {t('Open as layers of one')}
          </span>
        </Item>
      ) : null}
      {merged ? (
        <Item onClick={() => askMergeAgain(merged)}>
          <span className="whitespace-nowrap">{t('Merge again…')}</span>
        </Item>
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
      <Sub>
        <SubTrigger>{t('Add to a collection')}</SubTrigger>
        <SubContent className="max-w-72">
          {collections.map((collection) =>
            // What a smart one has is its filter's to say, a set's its collections'.
            !isHand(collection) ? null : (
              <Item
                key={collection.id}
                onClick={() => void putIn(collection, ids)}
              >
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  {collection.name}
                </span>
              </Item>
            ),
          )}
          <Item onClick={() => askName({ make: { works: ids } })}>
            {t('New collection…')}
          </Item>
        </SubContent>
      </Sub>
      <Separator />
      {ids.length > 1 ? (
        <Item onClick={() => void stackPicked(ids)}>
          {line(t('Stack'), LIBRARY_KEYS.stack.id)}
        </Item>
      ) : null}
      {ids.length > 1 ? (
        <Item onClick={() => askStack(ids)}>{t('Stack by time…')}</Item>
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
      {ids.length > 1 ? (
        <Item onClick={() => void askDuplicates(ids)}>
          {line(t('Find photos kept twice…'), '')}
        </Item>
      ) : null}
      {ids.length > 1 || inStack.length ? <Separator /> : null}
      {here ? (
        <Sub>
          <SubTrigger>{t('Place in the collection')}</SubTrigger>
          <SubContent>
            {(
              [
                ['first', t('First')],
                ['earlier', t('Earlier')],
                ['later', t('Later')],
                ['last', t('Last')],
              ] as const
            ).map(([to, word]) => (
              <Item key={to} onClick={() => placeBy(ids, to, showing.ids)}>
                {word}
              </Item>
            ))}
          </SubContent>
        </Sub>
      ) : null}
      {here ? (
        <Item onClick={() => removeHere(ids, stacks)}>
          {line(t('Take out of the collection'), LIBRARY_KEYS.remove.id)}
        </Item>
      ) : null}
      <Item onClick={() => removePicked(ids, stacks)}>
        {line(t('Remove from Recent'), here ? '' : LIBRARY_KEYS.remove.id)}
      </Item>
    </>
  );
}
