'use client';

import { cn, type FileLook, type Looker, useT } from '@photo/editor';
import { Image } from '@photo/editor/host';
import { CheckIcon, ImageOffIcon } from 'lucide-react';
import { type MouseEvent, memo, useEffect, useState } from 'react';

/** A file that may come in. */
export type Candidate = {
  /** Its place among them, which is its name here. */
  key: string;
  file: File;
  /** A work refers to it already. */
  isHere: boolean;
};

/** What a file looks like: null while it is looked at, false when it is no picture. */
function useLook(file: File, looker: Looker) {
  const [url, setUrl] = useState<string | false | null>(null);
  useEffect(() => {
    let isShown = true;
    let made: string | null = null;
    looker.look(file).then(
      (look: FileLook) => {
        if (!isShown) return;
        made = URL.createObjectURL(look.small);
        setUrl(made);
      },
      () => {
        if (isShown) setUrl(false);
      },
    );
    return () => {
      isShown = false;
      looker.leave(file);
      if (made) URL.revokeObjectURL(made);
    };
  }, [file, looker]);
  return url;
}

/** One photo on the Import screen: whole, checked when it comes in. */
export const CandidateCell = memo(function CandidateCell({
  candidate,
  looker,
  isIn,
  onPress,
}: {
  candidate: Candidate;
  looker: Looker;
  isIn: boolean;
  onPress: (key: string, range: boolean) => void;
}) {
  const t = useT();
  const { file, key, isHere } = candidate;
  const url = useLook(file, looker);
  return (
    // biome-ignore lint/a11y/useSemanticElements: the whole picture is it, and ⇧ makes a range
    <button
      type="button"
      role="checkbox"
      aria-checked={isIn}
      aria-label={
        isHere ? t('{name}, here already', { name: file.name }) : file.name
      }
      data-candidate={file.name}
      onClick={(event: MouseEvent) => onPress(key, event.shiftKey)}
      className="group/one relative block size-full overflow-hidden rounded-lg bg-muted/50 outline-none select-none focus-visible:ring-[3px] focus-visible:ring-ring focus-visible:ring-inset"
    >
      {url ? (
        <Image
          src={url}
          alt=""
          fill
          unoptimized
          className={cn(
            'object-contain transition-opacity motion-reduce:transition-none',
            !isIn && 'opacity-30',
          )}
        />
      ) : url === false ? (
        <span className="absolute inset-0 grid place-items-center text-faint">
          <ImageOffIcon aria-hidden className="size-5" />
        </span>
      ) : null}
      <span
        aria-hidden
        className={cn(
          'absolute top-2 left-2 grid size-5 place-items-center rounded-full border-[1.5px] border-white bg-black/35 text-transparent shadow-sm',
          isIn && 'border-brand bg-brand text-brand-foreground',
        )}
      >
        <CheckIcon className="size-3.5" />
      </span>
      {isHere ? (
        <span
          aria-hidden
          className="absolute top-2 right-2 rounded-full bg-black/55 px-2 py-0.5 text-2xs whitespace-nowrap text-white"
        >
          {t('Here already')}
        </span>
      ) : null}
      <span
        aria-hidden
        className="absolute inset-x-0 bottom-0 max-h-full overflow-y-auto bg-linear-to-t from-black/75 to-transparent px-2.5 pt-6 pb-1.5 text-left text-2xs text-white opacity-0 transition-opacity [overflow-wrap:anywhere] group-hover/one:opacity-100 group-focus-visible/one:opacity-100 motion-reduce:transition-none pointer-coarse:opacity-100"
      >
        {file.name}
      </span>
    </button>
  );
});
