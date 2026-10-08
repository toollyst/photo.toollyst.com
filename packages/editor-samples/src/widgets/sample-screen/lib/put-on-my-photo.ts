import { openPhotoFiles, pickPhotoFiles, putSampleOn } from '@photo/editor';

/**
 * "Use these on my photo": the person picks a photo, it opens, and the
 * sample's layers go on it as one edit, the crop cut again for it.
 */
export async function putOnMyPhoto(sampleId: string) {
  const [file] = await pickPhotoFiles({ multiple: false });
  if (!file) return;
  const [photoId] = await openPhotoFiles([file]);
  if (photoId) putSampleOn(sampleId, photoId);
}
