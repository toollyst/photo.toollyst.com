import { translate } from '@photo/editor';
import { toast } from '@photo/ui/components/toast';

let last: string | null = null;

/** Says why nothing was painted, in place of what was said before; `act`: what can be done about it. */
export function say(
  title: string,
  description?: string,
  act?: { name: string; run: () => void },
) {
  if (last) toast.close(last);
  last = toast.add({
    type: 'info',
    title: translate(title),
    description: description && translate(description),
    ...(act
      ? {
          actionProps: { children: translate(act.name), onClick: act.run },
        }
      : {}),
  });
}
