'use client';

import {
  cn,
  exportedFile,
  failureSaid,
  formatBytes,
  holdingLeave,
  holdsHdr,
  type ImageFormat,
  msg,
  type NotDrawn,
  PhoneSheet,
  RenderStopped,
  retryNotDrawn,
  SAVE_FOR,
  type SaveFor,
  saveProject,
  showsLight,
  translate,
  useDelayed,
  useExportRequest,
  useIsPhone,
  useNotDrawn,
  usePhotoStore,
  useT,
} from '@photo/editor';
import { clipboard, saver } from '@photo/editor/platform';
import { Button } from '@photo/ui/components/button';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@photo/ui/components/popover';
import { RadioGroup, RadioGroupItem } from '@photo/ui/components/radio-group';
import { Spinner } from '@photo/ui/components/spinner';
import { Switch } from '@photo/ui/components/switch';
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
  XIcon,
} from 'lucide-react';
import { useEffect, useState } from 'react';

type Format = ImageFormat | 'pdf' | 'psd' | 'project';

const FORMATS: { id: Format; name: string; hint: string }[] = [
  { id: 'image/jpeg', name: 'JPEG', hint: msg('For sharing and posting.') },
  {
    id: 'image/png',
    name: 'PNG',
    hint: msg('Sharp edges, keeps transparency.'),
  },
  { id: 'image/webp', name: 'WebP', hint: msg('Smaller files for the web.') },
  {
    id: 'image/avif',
    name: 'AVIF',
    hint: msg('The smallest files. Takes longer to make.'),
  },
  { id: 'pdf', name: 'PDF', hint: msg('One page, ready to print.') },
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

const isImage = (format: Format): format is ImageFormat =>
  format.startsWith('image/');

/** How much a format and size weigh, from the file itself, a moment after a change. */
function useWeight(
  photoId: string,
  format: Format,
  size: SaveFor,
  hdr: boolean,
  on: boolean,
) {
  const updatedAt = usePhotoStore((s) => s.photos[photoId]?.updatedAt);
  const [weight, setWeight] = useState<{ key: string; bytes: number } | null>(
    null,
  );
  const key = `${photoId}|${format}|${size}|${hdr}|${updatedAt}`;
  // A PSD, a project file or an AVIF is built only when saved: no guess for them.
  const measured =
    on && ((isImage(format) && format !== 'image/avif') || format === 'pdf');
  useEffect(() => {
    if (!measured) return;
    let live = true;
    const timer = window.setTimeout(() => {
      exportedFile(photoId, size, format as ImageFormat | 'pdf', undefined, {
        hdr,
      })
        .then(({ blob }) => live && setWeight({ key, bytes: blob.size }))
        .catch(() => {});
    }, 300);
    return () => {
      live = false;
      window.clearTimeout(timer);
    };
  }, [measured, photoId, format, size, hdr, key]);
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
  const [format, setFormat] = useState<Format>('image/jpeg');
  const [size, setSize] = useState<SaveFor>('original');
  // What is being made: the copy or the saved file.
  const [busy, setBusy] = useState<'copy' | 'save' | null>(null);
  // Said once it takes a while: a spinner where the button's icon is.
  const slow = useDelayed(busy !== null);
  // An HDR photo's light past white, in the formats that hold it.
  const light = usePhotoStore((s) => {
    const photo = s.photos[photoId];
    return !!photo && showsLight(photo, s.results[photoId]);
  });
  const [wantsHdr, setWantsHdr] = useState(true);
  const hdr = light && wantsHdr && holdsHdr(format);
  const weight = useWeight(photoId, format, size, hdr, open);
  // An AVIF takes seconds to make: how far it is, and what stops it.
  const [making, setMaking] = useState<{
    done: number;
    total: number;
    stop: () => void;
  } | null>(null);
  const sized = isImage(format);
  // A project file keeps every layer, drawn or not.
  const whole = format === 'project';
  const layers = useNotDrawn(photoId);
  const name = usePhotoStore((s) => s.photos[photoId]?.name);
  const failed = usePhotoStore((s) => s.results[photoId]?.failed);
  const unmade = !!failed && !whole;

  const save = async () => {
    setBusy('save');
    const stop = new AbortController();
    if (format === 'image/avif') {
      setMaking({ done: 0, total: 0, stop: () => stop.abort() });
    }
    try {
      if (format === 'project') {
        const saved = await holdingLeave('export', () =>
          saveProject(photoId, { as: true }),
        );
        if (saved) onDone();
        return;
      }
      const { saved, smaller } = await holdingLeave('export', async () => {
        const { blob, name, smaller } = await exportedFile(
          photoId,
          sized ? size : 'original',
          format,
          undefined,
          {
            hdr,
            signal: stop.signal,
            tell: ({ done, total }) =>
              setMaking((now) => now && { ...now, done, total }),
          },
        );
        // Made: what is left is the person's, in the save dialog.
        setMaking(null);
        return { saved: await saver().save(blob, name), smaller };
      });
      // Cancelled in the save dialog: Export stays as it is.
      if (!saved) return;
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
      if (error instanceof RenderStopped) return;
      toast.add({
        type: 'error',
        title: translate('Couldn’t export the photo'),
        description: failureSaid(error, translate('Try again.')),
      });
    } finally {
      setBusy(null);
      setMaking(null);
    }
  };

  const copy = async () => {
    setBusy('copy');
    try {
      await holdingLeave('export', async () => {
        const { blob, smaller } = await exportedFile(
          photoId,
          size,
          'image/png',
        );
        await clipboard().writeImage(blob);
        toast.add({
          type: smaller ? 'info' : 'success',
          title: translate('Copied'),
          ...(smaller ? { description: smaller.said, timeout: 8000 } : {}),
        });
      });
      onDone();
    } catch (error) {
      toast.add({
        type: 'error',
        title: translate('Couldn’t copy the photo'),
        description: failureSaid(error, translate('Save it instead.')),
      });
    } finally {
      setBusy(null);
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
        {FORMATS.map(({ id, name, hint }) => (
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
                {t(hint)}
              </span>
            </span>
          </label>
        ))}
      </RadioGroup>
      <div className="grid grid-cols-1 gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          {t('Size')}
        </span>
        <ToggleGroup
          aria-label={t('Size')}
          value={[size]}
          onValueChange={(value) => {
            const [next] = value as SaveFor[];
            if (next) setSize(next);
          }}
          disabled={!sized}
          variant="outline"
          className="w-full"
        >
          {SAVE_FOR.map((option) => (
            <ToggleGroupItem
              key={option.id}
              value={option.id}
              className="flex-1 whitespace-nowrap"
            >
              {t(option.label)}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
        <p
          role="status"
          className="min-h-4 text-xs whitespace-nowrap text-muted-foreground"
        >
          {making && slow
            ? making.total > 1
              ? t('Making the AVIF… {done} of {total}', {
                  done: Math.min(making.done + 1, making.total),
                  total: making.total,
                })
              : t('Making the AVIF…')
            : weight === null
              ? ''
              : t('About {size}', { size: formatBytes(weight) })}
        </p>
      </div>
      {light ? (
        // biome-ignore lint/a11y/noLabelWithoutControl: the switch inside is its control.
        <label
          className={cn(
            'flex cursor-pointer items-center gap-3',
            // Its place stays, so the buttons under it don't move.
            !holdsHdr(format) && 'invisible',
          )}
        >
          <span className="grid min-w-0 flex-1 grid-cols-1">
            <span className="text-(length:--text-ui) font-medium whitespace-nowrap">
              HDR
            </span>
            <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
              {t(
                'Brighter than white on an HDR screen, the ordinary picture elsewhere.',
              )}
            </span>
          </span>
          <Switch
            aria-label="HDR"
            checked={wantsHdr}
            onCheckedChange={setWantsHdr}
          />
        </label>
      ) : null}
      {whole ? null : (
        <NotInFile
          layers={layers}
          photo={name}
          failed={failed}
          photoId={photoId}
        />
      )}
      <div className="flex gap-2">
        {making ? (
          <Button
            variant="secondary"
            className="flex-1"
            onClick={() => making.stop()}
          >
            <XIcon />
            {t('Cancel')}
          </Button>
        ) : (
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
        )}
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
