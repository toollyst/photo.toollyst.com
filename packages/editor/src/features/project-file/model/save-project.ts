import { toast } from '@photo/ui/components/toast';
import {
  projectFile,
  projectPlace,
  rememberProjectPlace,
} from '../../../entities/photo';
import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';
import { documents } from '../../../shared/platform';

/**
 * Saves a photo as a project file (.toollyst), every layer kept editable:
 * where it was saved or opened before (⌘S), or where the person picks
 * (`as`, ⇧⌘S; the first save too). A browser downloads it. Resolves with
 * whether it was saved.
 */
export async function saveProject(
  photoId: string,
  { as = false }: { as?: boolean } = {},
): Promise<boolean> {
  try {
    const { blob, name, missing } = await projectFile(photoId);
    const before = as ? null : projectPlace(photoId);
    const place = before ?? (await documents().saveAs(blob, name));
    if (!place) return false;
    if (before) await documents().save(before, blob);
    else rememberProjectPlace(photoId, place);
    toast.add(
      missing.length
        ? {
            type: 'warning',
            title: translate('Project saved without some pixels'),
            description: translate(
              'What {names} drew from wasn’t open or found, so they draw nothing in it.',
              {
                names: shortenMiddle(
                  missing.map((each) => translate(each)).join(', '),
                  80,
                ),
              },
            ),
            timeout: 10000,
          }
        : {
            type: 'success',
            title: translate('Project saved'),
            description: shortenMiddle(place.name),
          },
    );
    return true;
  } catch {
    toast.add({
      type: 'error',
      title: translate('Couldn’t save the project'),
      description: translate('Try again.'),
    });
    return false;
  }
}
