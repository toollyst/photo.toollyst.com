import { toast } from '@photo/ui/components/toast';

import { translate } from '../../../shared/i18n';
import { shortenMiddle } from '../../../shared/lib/format';

/** Says that a library file didn't read and was kept aside (`aside`); nothing when none was. */
export function tellSetAside(title: string, aside: string | null) {
  if (!aside) return;
  toast.add({
    type: 'warning',
    title,
    description: translate(
      'The file was kept as {name} in the library folder, and a new one starts.',
      { name: shortenMiddle(aside.split('/').pop() ?? aside) },
    ),
    timeout: 10000,
  });
}
