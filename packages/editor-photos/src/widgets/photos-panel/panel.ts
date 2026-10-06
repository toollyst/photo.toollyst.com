import { definePanel, msg } from '@photo/editor';
import { ImagesIcon } from 'lucide-react';
import { PhotosPanel } from './ui/photos-panel';

/** The open photos: pick one, add more, download them all. */
export const photosPanel = definePanel({
  id: 'photos',
  title: msg('Photos'),
  icon: ImagesIcon,
  mobileTab: true,
  places: { 'left-top': PhotosPanel },
});
