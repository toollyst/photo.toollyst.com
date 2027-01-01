'use client';

import { animationOf, timelineOf } from '@photo/doc';
import {
  askExport,
  cn,
  exportAgain,
  exportedFile,
  failureSaid,
  formatBytes,
  hasExported,
  holdingLeave,
  type ImageFormat,
  msg,
  type NotDrawn,
  PhoneSheet,
  retryNotDrawn,
  SAVE_FOR,
  type SaveFor,
  saveProject,
  settled,
  translate,
  useDelayed,
  useExportRequest,
  useIsPhone,
  useNotDrawn,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { clipboard, saver } from '@photo/editor/platform';
import type { PdfLock } from '@photo/engine';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { RadioGroup, RadioGroupItem } from '@photo/ui/components/radio-group';
import { Spinner } from '@photo/ui/components/spinner';
import { toast } from '@photo/ui/components/toast';
import {
  ToggleGroup,
  ToggleGroupItem,
} from '@photo/ui/components/toggle-group';
import {
  CopyIcon,
  DownloadIcon,
  RotateCwIcon,
  TriangleAlertIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

import { isLocked, PdfLockFields } from './pdf-lock-fields';

type Format = ImageFormat | 'mp4' | 'gif' | 'pdf' | 'cmyk' | 'psd' | 'project';

const FORMATS: { id: Format; name: string; hint: string }[] = [
  {
    id: 'mp4',
    name: 'MP4',
    hint: msg('The timeline as a video, with its sound.'),
  },
  {
    id: 'gif',
    name: 'GIF',
    hint: msg('Moves by itself anywhere, without sound.'),
  },
  { id: 'image/jpeg', name: 'JPEG', hint: msg('For sharing and posting.') },
  {
    id: 'image/png',
    name: 'PNG',
    hint: msg('Sharp edges, keeps transparency.'),
  },
  { id: 'image/webp', name: 'WebP', hint: msg('Smaller files for the web.') },
  { id: 'pdf', name: 'PDF', hint: msg('One page, ready to print.') },
  {
    id: 'cmyk',
    name: 'TIFF · CMYK',
    hint: msg('For a printer, in the inks of the print preview.'),
  },
  {
    id: 'psd',
    name: 'PSD',
    hint: msg('Opens in Photoshop with every layer.'),
  },
  {
    id: 'project',
    name: msg('Project'),
    hint: msg('A .toollyst file: open it here later and keep editing.'),
  },
];

/** What a PDF is for: anyone, or a print shop that takes only PDF/X. */
type PdfKind = 'pdf' | 'pdfx' | 'pdfx1a';
const PDF_KINDS: { id: PdfKind; name: string; hint: string }[] = [
  { id: 'pdf', name: 'PDF', hint: msg('One page, ready to print.') },
  {
    id: 'pdfx',
    name: 'PDF/X-4',
    hint: msg('For a print shop: type and shapes stay sharp.'),
  },
  {
    id: 'pdfx1a',
    name: 'PDF/X-1a',
    hint: msg('For a print shop: one flat page in its inks.'),
  },
];

const isImage = (format: Format | PdfKind): format is ImageFormat =>
  format.startsWith('image/');

/** How much a format and size weigh, from the file itself, a moment after a change. */
function useWeight(
  photoId: string,
  format: Format | PdfKind,
  size: SaveFor,
  on: boolean,
) {
  const updatedAt = usePhotoStore((s) => s.photos[photoId]?.updatedAt);
  const [weight, setWeight] = useState<{ key: string; bytes: number } | null>(
    null,
  );
  const key = `${photoId}|${format}|${size}|${updatedAt}`;
  // A PSD, a PDF/X or a project file is built only when saved: no guess for them.
  const measured = on && (isImage(format) || format === 'pdf');
  useEffect(() => {
    if (!measured) return;
    let live = true;
    const timer = window.setTimeout(() => {
      exportedFile(photoId, size, format as ImageFormat | 'pdf')
        .then(({ blob }) => live && setWeight({ key, bytes: blob.size }))
        .catch(() => {});
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [measured, photoId, format, size, key]);
  return measured && weight?.key === key ? weight.bytes : null;
}

/**
 * What the file will not have, said before it is made: the layers that
 * couldn't be drawn and why (or that the photo couldn't be calculated at
 * all), with Try again. Nothing when every layer is in the picture.
 */
function NotInFile({
  layers,
  photo,
  failed,
  photoId,
}: {
  layers: readonly NotDrawn[];
  /** The photo's name, to tell a layer of another one it shows. */
  photo: string | undefined;
  failed: string | undefined;
  photoId: string;
}) {
  const t = useT();
  const computing = usePhotoStore((s) => !!s.computing[photoId]);
  if (!failed && !layers.length) return null;
  // One layer may say several things.
  const count = new Set(
    layers.map((layer) => `${layer.photoId}:${layer.layerId}`),
  ).size;
  return (
    <div
      role="alert"
      className="grid grid-cols-1 gap-2 rounded-xl bg-accent p-3 text-(length:--text-ui)"
    >
      <div className="flex items-start gap-2">
        <TriangleAlertIcon className="mt-0.5 size-4 shrink-0 text-warning" />
        <p className="min-w-0 font-medium [overflow-wrap:anywhere]">
          {failed
            ? t('This photo couldn’t be calculated')
            : count === 1
              ? t('A layer couldn’t be drawn and won’t be in the file')
              : t('{count} layers couldn’t be drawn and won’t be in the file', {
                  count,
                })}
        </p>
      </div>
      {failed ? (
        <p className="text-muted-foreground [overflow-wrap:anywhere]">
          {t(failed)}
        </p>
      ) : (
        <ul className="grid max-h-32 grid-cols-1 gap-1.5 overflow-y-auto scrollbar-thin scrollbar-thumb-border scrollbar-track-transparent">
          {layers.map((layer) => (
            <li
              key={`${layer.photoId}:${layer.stepId}`}
              className="text-muted-foreground [overflow-wrap:anywhere]"
            >
              <span className="block text-foreground">
                {layer.photo && layer.photo !== photo
                  ? t('{layer} of {photo}', {
                      layer: t(layer.layer),
                      photo: layer.photo,
                    })
                  : t(layer.layer)}
              </span>
              {t(layer.why)}
            </li>
          ))}
        </ul>
      )}
      <Button
        variant="outline"
        size="sm"
        disabled={computing}
        onClick={() => retryNotDrawn(photoId)}
        className="justify-self-start pointer-coarse:h-11"
      >
        <RotateCwIcon />
        {t('Try again')}
      </Button>
    </div>
  );
}

/** One of a few, side by side. */
function Choices<Id extends string>({
  name,
  all,
  value,
  onChange,
  disabled = false,
}: {
  name: string;
  all: readonly { id: Id; name: string }[];
  value: Id;
  onChange: (id: Id) => void;
  disabled?: boolean;
}) {
  const t = useT();
  return (
    <ToggleGroup
      aria-label={name}
      value={[value]}
      onValueChange={(next) => {
        if (next[0]) onChange(next[0] as Id);
      }}
      disabled={disabled}
      variant="outline"
      className="w-full"
    >
      {all.map((each) => (
        <ToggleGroupItem
          key={each.id}
          value={each.id}
          className="flex-1 whitespace-nowrap"
        >
          {t(each.name)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

function ExportPanel({
  photoId,
  open,
  onDone,
}: {
  photoId: string;
  open: boolean;
  onDone: () => void;
}) {
  const t = useT();
  // What moves goes out moving, until something else is chosen.
  const moves = usePhotoStore(({ photos: { [photoId]: photo } }) =>
    !photo
      ? null
      : timelineOf(photo)
        ? 'mp4'
        : animationOf(photo)
          ? 'gif'
          : null,
  );
  const [chosen, setFormat] = useState<Format | null>(null);
  const format: Format = chosen ?? moves ?? 'image/jpeg';
  /** Frames made of all there are. */
  const [frames, setFrames] = useState<{ done: number; total: number } | null>(
    null,
  );
  const making = useRef<AbortController>(null);
  const [size, setSize] = useState<SaveFor>('original');
  // What is being made: the copy or the saved file.
  const [busy, setBusy] = useState<'copy' | 'save' | null>(null);
  // Said once it takes a while: a spinner where the button's icon is.
  const slow = useDelayed(busy !== null);
  // An export with settings went out before: one more goes the same way.
  const [canRepeat] = useState(hasExported);
  const status = usePhotoStore((s) => s.status[photoId]);
  const phone = useIsPhone();
  // Which press is still wanted: one that was canceled gives no file.
  const wanted = useRef(0);
  const cancel = () => {
    wanted.current++;
    making.current?.abort();
    setBusy(null);
    setFrames(null);
  };
  const [pdf, setPdf] = useState<PdfKind>('pdf');
  const [lock, setLock] = useState<PdfLock>({ print: true });
  const sized = isImage(format);
  // A project file keeps every layer, drawn or not.
  const whole = format === 'project';
  const layers = useNotDrawn(photoId);
  const name = usePhotoStore((s) => s.photos[photoId]?.name);
  const failed = usePhotoStore((s) => s.results[photoId]?.failed);
  const unmade = !!failed && !whole;
  // An inkjet's profile is of RGB: that printer mixes its inks itself.
  const inks = usePhotoStore((s) => {
    const press = s.photos[photoId]?.layout?.color?.press;
    return !press || !('model' in press) || press.model === 'cmyk';
  });

  // PDF/X-1a is of inks alone.
  const kinds = PDF_KINDS.filter(({ id }) => inks || id !== 'pdfx1a');
  const kind = kinds.find(({ id }) => id === pdf) ?? kinds[0];
  const file = format === 'pdf' ? kind.id : format;
  const weight = useWeight(photoId, file, size, open);

  const save = async () => {
    setBusy('save');
    const mine = ++wanted.current;
    const isCanceled = () => mine !== wanted.current;
    making.current = new AbortController();
    try {
      if (file === 'project') {
        const saved = await holdingLeave('export', () =>
          saveProject(photoId, { as: true }),
        );
        if (saved) onDone();
        return;
      }
      const { blob, name, smaller } = await holdingLeave('export', () =>
        exportedFile(photoId, sized ? size : 'original', file, undefined, {
          signal: making.current?.signal,
          ...(isLocked(lock) ? { lock } : {}),
          onFrame: (done, total) => {
            if (!isCanceled()) setFrames({ done, total });
          },
        }),
      );
      if (isCanceled()) return;
      // No place chosen: the sheet stays, with what was chosen in it.
      if (!(await saver().save(blob, name))) return;
      // A file not quite as asked is never a surprise.
      if (smaller) {
        toast.add({
          type: 'info',
          title: translate('Saved, not quite as asked'),
          description: smaller.said,
          timeout: 8000,
        });
      }
      onDone();
    } catch (error) {
      if (isCanceled()) return;
      toast.add({
        type: 'error',
        title: translate('Couldn’t export the photo'),
        description: failureSaid(error, translate('Try again.')),
      });
    } finally {
      if (!isCanceled()) {
        setBusy(null);
        setFrames(null);
      }
    }
  };

  const copy = async () => {
    setBusy('copy');
    const mine = ++wanted.current;
    const isCanceled = () => mine !== wanted.current;
    try {
      await holdingLeave('export', async () => {
        const { blob, smaller } = await exportedFile(
          photoId,
          size,
          'image/png',
        );
        if (isCanceled()) return;
        await clipboard().writeImage(blob);
        toast.add({
          type: smaller ? 'info' : 'success',
          title: translate('Copied'),
          ...(smaller ? { description: smaller.said, timeout: 8000 } : {}),
        });
      });
      if (!isCanceled()) onDone();
    } catch (error) {
      if (isCanceled()) return;
      toast.add({
        type: 'error',
        title: translate('Couldn’t copy the photo'),
        description: failureSaid(error, translate('Save it instead.')),
      });
    } finally {
      if (!isCanceled()) setBusy(null);
    }
  };

  return (
    <div aria-busy={busy !== null} className="grid grid-cols-1 gap-4">
      <RadioGroup
        aria-label={t('Format')}
        value={format}
        onValueChange={(value) => setFormat(value as Format)}
        className="gap-0.5"
      >
        {FORMATS.filter(({ id }) =>
          id === 'cmyk'
            ? inks
            : id === 'mp4'
              ? moves === 'mp4'
              : id !== 'gif' || !!moves,
        ).map(({ id, name, hint }) => (
          // biome-ignore lint/a11y/noLabelWithoutControl: the radio inside is its control.
          <label
            key={id}
            className={cn(
              'flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 hover:bg-accent',
              format === id && 'bg-accent',
            )}
          >
            <RadioGroupItem value={id} />
            <span className="grid min-w-0 flex-1 grid-cols-1">
              <span className="text-(length:--text-ui) font-medium whitespace-nowrap">
                {t(name)}
              </span>
              <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {t(id === 'pdf' ? kind.hint : hint)}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
      <div className="grid grid-cols-1 gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          {format === 'pdf' ? t('Kind of PDF') : t('Size')}
        </span>
        {format === 'pdf' ? (
          <Choices
            name={t('Kind of PDF')}
            all={kinds}
            value={kind.id}
            onChange={setPdf}
          />
        ) : (
          <Choices
            name={t('Size')}
            all={SAVE_FOR.map(({ id, label }) => ({ id, name: label }))}
            value={size}
            onChange={setSize}
            disabled={!sized}
          />
        )}
        <p className="min-h-4 text-xs text-muted-foreground">
          {weight === null
            ? ''
            : t('About {size}', { size: formatBytes(weight) })}
        </p>
      </div>
      {file === 'pdf' ? <PdfLockFields lock={lock} onChange={setLock} /> : null}
      {whole ? null : (
        <NotInFile
          layers={layers}
          photo={name}
          failed={failed}
          photoId={photoId}
        />
      )}
      <div className="flex gap-2">
        <Button
          variant="secondary"
          className="flex-1"
          disabled={busy !== null || !sized || unmade}
          onClick={() => void copy()}
        >
          {slow && busy === 'copy' ? (
            <Spinner aria-hidden className="motion-reduce:animate-none" />
          ) : (
            <CopyIcon />
          )}
          {t('Copy')}
        </Button>
        <Button
          className="flex-1"
          disabled={busy !== null || unmade}
          onClick={() => void save()}
        >
          {slow && busy === 'save' ? (
            <Spinner aria-hidden className="motion-reduce:animate-none" />
          ) : (
            <DownloadIcon />
          )}
          {t('Save…')}
        </Button>
      </div>
      <div className="-mt-2 flex items-center gap-2 pointer-coarse:min-h-11 min-h-8">
        {slow && busy && !(whole && busy === 'save') ? (
          <>
            <p
              role="status"
              className="m-0 min-w-0 flex-1 px-2.5 text-xs text-muted-foreground [overflow-wrap:anywhere]"
            >
              {frames
                ? t('Frame {done} of {total}', frames)
                : status
                  ? t(status)
                  : t('Making the file…')}
            </p>
            <Button
              variant="ghost"
              onClick={cancel}
              className="pointer-coarse:h-11"
            >
              {t('Cancel')}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              disabled={busy !== null}
              onClick={() => {
                onDone();
                askExport([photoId]);
              }}
              className="flex-1 pointer-coarse:h-11"
            >
              {t('More settings…')}
            </Button>
            {canRepeat ? (
              <Button
                variant="ghost"
                disabled={busy !== null || unmade}
                onClick={() => {
                  onDone();
                  void exportAgain([photoId], phone);
                }}
                className="flex-1 pointer-coarse:h-11"
              >
                {t('As last time')}
              </Button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}

/** Export on the top bar: taller for a finger. */
const EXPORT_BUTTON = 'h-8 rounded-lg px-3.5 pointer-coarse:h-11';

/**
 * Export, from the top bar: a format (each with what it is for), a size,
 * what the file will weigh, and Copy or Save…. The files are the ones
 * Download makes (`exportedFile`); a project file is saved where the person
 * picks. On a phone, in a sheet from the bottom.
 */
export function ExportButton({ photoId }: { photoId: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const phone = useIsPhone();
  // Asked for elsewhere (the leave guard's Export…): opens as if clicked.
  const asked = useExportRequest((s) => s.photoId === photoId);
  // What the hand did and still waits is on the photo before the sheet says anything of it.
  useEffect(() => {
    if (open) void settled(photoId).catch(() => {});
  }, [open, photoId]);
  useEffect(() => {
    if (!asked) return;
    setOpen(true);
    useExportRequest.setState({ photoId: null });
  }, [asked]);
  if (phone) {
    return (
      <>
        <Button
          variant="outline"
          size="sm"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className={EXPORT_BUTTON}
        >
          {t('Export')}
        </Button>
        <PhoneSheet title={t('Export')} open={open} onOpenChange={setOpen}>
          <ExportPanel
            photoId={photoId}
            open={open}
            onDone={() => setOpen(false)}
          />
        </PhoneSheet>
      </>
    );
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button variant="outline" size="sm" className={EXPORT_BUTTON} />
        }
      >
        {t('Export')}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        aria-label={t('Export')}
        className="w-[360px] max-w-[calc(100vw-32px)] rounded-2xl"
      >
        <ExportPanel
          photoId={photoId}
          open={open}
          onDone={() => setOpen(false)}
        />
      </PopoverContent>
    </Popover>
  );
}
