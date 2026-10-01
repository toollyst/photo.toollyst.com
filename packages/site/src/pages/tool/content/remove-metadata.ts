import type { ToolPageContent } from '../../../shared/lib/seo';

export const removeMetadata: ToolPageContent = {
  title: 'Remove metadata and location from a photo',
  description:
    'Remove EXIF metadata from photos in your browser: GPS location, camera model and date taken. See what a photo reveals, then save a clean copy. Nothing is uploaded.',
  intro:
    'Open a photo to see the camera, date and location it records, then download a copy with all of that removed. The picture itself stays the same.',
  steps: [
    'Open a photo. Drop it here, paste it, or choose a file.',
    'Select Source to see the camera, date and location the file records.',
    'Download the output, which carries none of it.',
  ],
  features: [
    'Removes GPS location, camera, date and other EXIF tags',
    'Shows what a photo records before you share it',
    'Keeps the format, size and look of the photo',
    'No uploads, no sign-up, no watermark',
  ],
  faq: [
    [
      'Can someone see where a photo was taken?',
      'Often, yes. Phones usually save GPS coordinates inside the photo file, and anyone who gets the original file can read them.',
    ],
    [
      'What metadata does this remove?',
      'All of it: location, camera and lens, date taken, editing software and any other EXIF tags. Only the picture is saved.',
    ],
    [
      'Does removing metadata change the photo?',
      'The picture stays the same. JPEG and WebP photos are saved again at 92% quality, which is hard to tell apart from the original, and PNG stays lossless.',
    ],
    [
      'Do other tools here keep the metadata?',
      'Usually not: when a tool changes the photo, the saved file is written fresh without the original metadata. This tool makes sure of it without changing anything else.',
    ],
    [
      'Are my photos uploaded?',
      'No. The metadata is removed in your browser, and the photo never leaves your device.',
    ],
  ],
  related: ['compress-image', 'blur-image', 'convert-image'],
};
