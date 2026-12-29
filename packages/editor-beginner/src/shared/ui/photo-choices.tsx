'use client';

import {
  openBeside,
  photoThumbUrl,
  pickPhotoFiles,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { Image } from '@photo/editor/host';
import { Button } from '@photo/ui/components/button';
import { ImagePlusIcon } from 'lucide-react';

/** An open photo to pick, its name under it; pressed when it is the one. */
function Choice({
  id,
  chosen,
  onPick,
}: {
  id: string;
  chosen: boolean;
  onPick: () => void;
}) {
  const name = usePhotoStore((s) => s.photos[id]?.name ?? '');
  const picture = usePhotoStore((s) => {
    const photo = s.photos[id];
    return photo && photoThumbUrl(photo, s.results[id]);
  });
  return (
    <li className="min-w-0">
      <button
        type="button"
        data-reference={id}
        aria-pressed={chosen}
        onClick={onPick}
        className="group grid w-full cursor-pointer grid-cols-1 gap-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <span className="relative block aspect-4/3 overflow-hidden rounded-lg border-2 border-transparent bg-checkerboard bg-clip-padding group-hover:opacity-85 group-aria-pressed:border-brand">
          {picture ? (
            <Image
              src={picture}
              alt=""
              fill
              unoptimized
              className="object-cover"
            />
          ) : null}
        </span>
        <span className="px-0.5 text-center text-xs leading-4 [overflow-wrap:anywhere] group-aria-pressed:text-brand">
          {name}
        </span>
      </button>
    </li>
  );
}

/**
 * One of the other open photos, by its picture, or one opened for it beside
 * this one, which stays in front.
 */
export function PhotoChoices({
  photoId,
  value,
  onPick,
}: {
  /** The photo it is for: not one of them. */
  photoId: string;
  value: string | undefined;
  onPick: (id: string) => void;
}) {
  const t = useT();
  const here = usePhotoStore((s) => !!value && value in s.photos);
  const tabs = usePhotoStore((s) => s.tabs);
  const others = tabs.filter((id) => id !== photoId);
  // The one picked shows though its place in the strip is closed.
  const choices =
    value && here && !others.includes(value) ? [value, ...others] : others;
  const open = async () => {
    const files = await pickPhotoFiles();
    if (!files.length) return;
    const [first] = await openBeside(files);
    if (first) onPick(first);
  };
  return (
    <>
      {choices.length ? (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(5rem,1fr))] gap-2 p-0">
          {choices.map((id) => (
            <Choice
              key={id}
              id={id}
              chosen={id === value}
              onPick={() => onPick(id)}
            />
          ))}
        </ul>
      ) : null}
      <Button
        variant="outline"
        size="sm"
        onClick={() => void open()}
        className="w-full pointer-coarse:h-11"
      >
        <ImagePlusIcon />
        {t('Open a photo')}
      </Button>
    </>
  );
}
