'use client';

import { Button } from '@photo/ui/components/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@photo/ui/components/dialog';
import { useMemo } from 'react';

import { usePhotoStore } from '../../../entities/photo';
import { msg, useT } from '../../../shared/i18n';
import {
  ChoiceRow,
  NumberRow,
  SliderRow,
} from '../../../shared/ui/setting-rows';
import { type WorkVideoSettings, workMoments } from '../lib/work-video';
import { askWorkVideo, saveWorkVideo, useWorkVideo } from '../model/make';

const SIZES = [
  { value: '1080', label: msg('1080p') },
  { value: '2160', label: msg('4K') },
  { value: 'photo', label: msg('As the photo') },
];
const VIEWS = [
  { value: 'whole', label: msg('All of the photo') },
  { value: 'follow', label: msg('Closer to each edit') },
];

/** How a photo was made, as a video: how long, seen from where and how large. */
export function WorkVideoDialog() {
  const t = useT();
  const { photoId, settings } = useWorkVideo();
  const photo = usePhotoStore((s) => (photoId ? s.photos[photoId] : undefined));
  const edits = useMemo(
    () => (photo ? Math.max(0, workMoments(photo.id).length - 1) : 0),
    [photo],
  );
  const set = (changes: Partial<WorkVideoSettings>) =>
    useWorkVideo.setState({ settings: { ...settings, ...changes } });
  const close = () => askWorkVideo(null);
  const each = edits / settings.seconds;
  return (
    <Dialog open={!!photo} onOpenChange={(open) => !open && close()}>
      <DialogContent className="font-studio sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t('Video of the work')}</DialogTitle>
          <DialogDescription>
            {edits === 0
              ? t('Nothing was done to this photo yet.')
              : each >= 1
                ? t('{count} edits, about {each} a second.', {
                    count: edits,
                    each: Math.round(each * 10) / 10,
                  })
                : t('{count} edits, about {each} seconds each.', {
                    count: edits,
                    each: Math.round(10 / each) / 10,
                  })}
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-2">
          <NumberRow
            label={t('Length')}
            value={settings.seconds}
            min={2}
            max={3600}
            unit="s"
            onChange={(seconds) => set({ seconds })}
          />
          <ChoiceRow
            label={t('Shows')}
            value={settings.follow ? 'follow' : 'whole'}
            options={VIEWS}
            onChange={(value) => set({ follow: value === 'follow' })}
          />
          <ChoiceRow
            label={t('Size')}
            value={settings.short ? String(settings.short) : 'photo'}
            options={SIZES}
            onChange={(value) =>
              set({ short: value === 'photo' ? null : Number(value) })
            }
          />
          <SliderRow
            label={t('Quality')}
            value={settings.quality}
            onChange={(quality) => set({ quality })}
          />
        </div>
        <DialogFooter>
          <Button
            disabled={!edits}
            className="pointer-coarse:h-11"
            onClick={() => {
              if (!photo) return;
              close();
              void saveWorkVideo(photo.id, settings);
            }}
          >
            {t('Save the video')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
