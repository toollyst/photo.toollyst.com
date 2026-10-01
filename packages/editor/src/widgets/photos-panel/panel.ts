import { ImagesIcon } from 'lucide-react';
import { definePanel } from '../../shared/panels';
import { PhotosPanel } from './ui/photos-panel';

/** The open photos: pick one, add more, download them all. */
export const photosPanel = definePanel({
  id: 'photos',
  title: 'Photos',
  icon: ImagesIcon,
  mobileTab: true,
  places: { 'left-top': PhotosPanel },
});
