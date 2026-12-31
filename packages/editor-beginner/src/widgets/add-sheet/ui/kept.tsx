'use client';

import type { LibraryEntry } from '@photo/doc';
import {
  openPhotoFiles,
  sharedLibraryFile,
  sharedLibraryItems,
  useT,
} from '@photo/editor';
import { ensureFont, fontFamilyOf } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { IconButton } from '@photo/ui-fields';
import {
  DownloadIcon,
  EllipsisIcon,
  FolderOpenIcon,
  LayersIcon,
} from 'lucide-react';
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';

import { useSeen } from '../../../shared/lib/use/use-seen';
import {
  removeItem,
  renameItem,
  saveLibrary,
} from '../../../shared/model/library';
import { NameField } from '../../../shared/ui/name-field';
import { ownPaints, Round } from '../../../shared/ui/round';

/** The pictures of the library's layers, by their asset: read once for as long as the page is. */
const urls = new Map<string, Promise<string | null>>();
const urlOf = (picture: string) => {
  let url = urls.get(picture);
  if (!url) {
    url = sharedLibraryFile(picture)
      .then((file) => file && URL.createObjectURL(file))
      .catch(() => null);
    urls.set(picture, url);
  }
  return url;
};

function useMade<T>(key: string, make: () => Promise<T | null>): T | null {
  const [made, setMade] = useState<{ key: string; value: T | null } | null>(
    null,
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: made of the key
  useEffect(() => {
    let stale = false;
    void make().then((value) => {
      if (!stale) setMade({ key, value });
    });
    return () => {
      stale = true;
    };
  }, [key]);
  return made?.key === key ? made.value : null;
}

/** Whether it was in view yet: of hundreds, only those looked at are read and given their menus. */
function useMet(part: RefObject<Element | null>): boolean {
  const seen = useSeen(part);
  const [met, setMet] = useState(false);
  if (seen && !met) setMet(true);
  return met;
}

const BOX = 'flex h-16 w-full shrink-0 items-center justify-center';

function LayerLook({ picture }: { picture: string }) {
  const part = useRef<HTMLSpanElement>(null);
  const met = useMet(part);
  const url = useMade(met ? picture : '', async () =>
    met ? urlOf(picture) : null,
  );
  return (
    <span ref={part} className={BOX}>
      {url ? (
        // biome-ignore lint/performance/noImgElement: the person's own picture, on this device
        <img
          src={url}
          alt=""
          draggable={false}
          className="h-16 w-full rounded-t-xl bg-checkerboard object-contain p-1"
        />
      ) : (
        <LayersIcon className="size-6 text-muted-foreground" />
      )}
    </span>
  );
}

type Letters = {
  font?: string;
  weight?: number;
  italic?: boolean;
  color?: string;
};

function StyleLook({ entry }: { entry: LibraryEntry }) {
  const t = useT();
  const { id, kind, mark } = entry;
  const part = useRef<HTMLSpanElement>(null);
  const met = useMet(part);
  const style = useMade(met ? `${id} ${mark}` : '', async () => {
    if (!met) return null;
    const { items } = await sharedLibraryItems([id]);
    const [item] = (items[kind] ?? []) as {
      style: Record<string, unknown>;
    }[];
    if (!item) return null;
    const { font, weight, italic } = item.style as Letters;
    if (font) await ensureFont(font, weight ?? 400, t('Aa'), italic);
    return item.style;
  });
  if (kind === 'graphicStyles') {
    const { fill, line } = ownPaints(style ?? {});
    return (
      <span ref={part} className={BOX}>
        {fill ? <Round paint={fill} className="size-9" /> : null}
        {line ? <Round paint={line} ring className="size-9" /> : null}
      </span>
    );
  }
  const { font, weight, italic, color } = (style ?? {}) as Letters;
  return (
    <span ref={part} className={BOX}>
      <span
        aria-hidden="true"
        className="text-2xl leading-none text-foreground"
        style={{
          fontFamily: font ? fontFamilyOf(font) : undefined,
          fontWeight: weight,
          fontStyle: italic ? 'italic' : undefined,
          color,
        }}
      >
        {t('Aa')}
      </span>
    </span>
  );
}

/** What an item of the library looks like. */
export function KeptLook({ entry }: { entry: LibraryEntry }) {
  if (entry.kind === 'elements') {
    return <LayerLook picture={entry.picture ?? ''} />;
  }
  if (entry.kind === 'swatches') {
    return (
      <span className={BOX}>
        <Round paint={entry.color ?? 'transparent'} className="size-9" />
      </span>
    );
  }
  return <StyleLook entry={entry} />;
}

/** An item's tile with what can be done to it in the library itself. */
export function KeptMenu({
  entry,
  children,
}: {
  entry: LibraryEntry;
  children: ReactNode;
}) {
  const t = useT();
  const [naming, setNaming] = useState(false);
  const part = useRef<HTMLDivElement>(null);
  const met = useMet(part);
  if (naming) {
    return (
      <div className="flex min-h-[92px] items-center rounded-xl bg-accent/50 p-2">
        <NameField
          label={t('Name')}
          value={entry.name}
          onChange={(name) => void renameItem(entry, name)}
          onDone={() => setNaming(false)}
        />
      </div>
    );
  }
  return (
    <div ref={part} className="group relative min-w-0" data-kept={entry.kind}>
      {children}
      {met ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <IconButton
                label={t('More of {name}', { name: entry.name })}
                icon={<EllipsisIcon className="size-3.5" />}
                className="absolute top-1 right-1 size-6 rounded-md bg-background/85 opacity-0 group-focus-within:opacity-100 group-hover:opacity-100 aria-expanded:opacity-100 pointer-coarse:size-9 pointer-coarse:opacity-100"
              />
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => setNaming(true)}
              className="whitespace-nowrap pointer-coarse:h-11"
            >
              {t('Rename')}
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              onClick={() => void removeItem(entry)}
              className="whitespace-nowrap pointer-coarse:h-11"
            >
              {t('Take out of the library')}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
    </div>
  );
}

/** Under the library's tiles: how things get in while there are none, and its file. */
export function LibraryFoot({ empty }: { empty: boolean }) {
  const t = useT();
  const files = useRef<HTMLInputElement>(null);
  return (
    <div className="col-span-full grid grid-cols-1 gap-2 pt-2">
      {empty ? (
        <p className="m-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          {t(
            'Logos, colors and styles you keep are here on every photo. A layer’s menu has Keep in the library.',
          )}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => files.current?.click()}
          className="pointer-coarse:h-11"
        >
          <FolderOpenIcon />
          {t('Open a library file…')}
        </Button>
        {empty ? null : (
          <Button
            variant="outline"
            size="sm"
            onClick={() => void saveLibrary()}
            className="pointer-coarse:h-11"
          >
            <DownloadIcon />
            {t('Save it as a file…')}
          </Button>
        )}
        <input
          ref={files}
          type="file"
          accept=".toollyst-library"
          multiple
          hidden
          aria-label={t('Library file')}
          onChange={(event) => {
            const picked = [...(event.target.files ?? [])];
            event.target.value = '';
            if (picked.length) void openPhotoFiles(picked);
          }}
        />
      </div>
    </div>
  );
}
