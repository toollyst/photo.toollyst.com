import { StraightenButtons } from '../../../shared/ui/straighten-buttons';
import { NoiseLate } from './noise-late';

/** What sets the perspective besides its sliders: the photo straightened by what is built in it, or by lines drawn along its walls. */
export function PerspectiveLead({ photoId }: { photoId: string }) {
  return (
    <div className="mb-3 grid grid-cols-1 gap-2">
      <StraightenButtons
        photoId={photoId}
        ways={['auto', 'vertical', 'full']}
        draws
      />
      <NoiseLate photoId={photoId} />
    </div>
  );
}
