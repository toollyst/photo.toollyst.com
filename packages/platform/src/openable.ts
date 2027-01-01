/*
 * Every kind of file the editor opens, by extension, and the type a file
 * of it is given when the system hands one over without one ('' when the
 * editor tells it by its name). One list for every way in (RT-164): the
 * app's File › Open, the window's pickers and the files the system opens,
 * so whatever drop and paste open, a picker picks too. Project files
 * (.toollyst) are offered where opening a project makes sense.
 */
export const OPENABLE_TYPES: Readonly<Record<string, string>> = {
  // Photos, read at their own depth.
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.avif': 'image/avif',
  '.heic': 'image/heic',
  '.heif': 'image/heif',
  '.tif': 'image/tiff',
  '.tiff': 'image/tiff',
  '.exr': 'image/x-exr',
  // Camera RAW, developed by LibRaw.
  '.3fr': 'image/x-raw',
  '.arw': 'image/x-raw',
  '.cr2': 'image/x-raw',
  '.cr3': 'image/x-raw',
  '.crw': 'image/x-raw',
  '.dcr': 'image/x-raw',
  '.dng': 'image/x-adobe-dng',
  '.erf': 'image/x-raw',
  '.fff': 'image/x-raw',
  '.iiq': 'image/x-raw',
  '.kdc': 'image/x-raw',
  '.mef': 'image/x-raw',
  '.mos': 'image/x-raw',
  '.mrw': 'image/x-raw',
  '.nef': 'image/x-raw',
  '.nrw': 'image/x-raw',
  '.orf': 'image/x-raw',
  '.pef': 'image/x-raw',
  '.raf': 'image/x-raw',
  '.raw': 'image/x-raw',
  '.rw2': 'image/x-raw',
  '.rwl': 'image/x-raw',
  '.sr2': 'image/x-raw',
  '.srf': 'image/x-raw',
  '.srw': 'image/x-raw',
  '.x3f': 'image/x-raw',
  // Drawings, Photoshop and Illustrator files and PDFs, opened as layers.
  '.svg': 'image/svg+xml',
  '.psd': 'image/vnd.adobe.photoshop',
  '.psb': 'image/vnd.adobe.photoshop',
  '.pdf': 'application/pdf',
  '.ai': 'application/illustrator',
  // Color looks and swatches, for the photo shown.
  '.cube': '',
  '.icc': '',
  '.icm': '',
  '.toollyst-library': '',
  '.ase': '',
  '.aco': '',
  '.css': '',
  '.scss': '',
  '.less': '',
  '.html': '',
  '.htm': '',
  // Videos, a clip on a layer.
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.ts': 'video/mp2t',
  '.mts': 'video/mp2t',
  '.m2ts': 'video/mp2t',
  // Sounds, on the video timeline.
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.opus': 'audio/opus',
  '.flac': 'audio/flac',
  '.aif': 'audio/aiff',
  '.aiff': 'audio/aiff',
  '.aifc': 'audio/aiff',
  // Fonts, for the text of the photo shown.
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

/** Every extension the editor opens, with its dot. */
export const OPENABLE_EXTENSIONS = Object.keys(OPENABLE_TYPES);
