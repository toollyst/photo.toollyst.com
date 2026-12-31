'use client';

import { useT } from '@photo/editor';
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@photo/ui/components/dropdown-menu';
import { IconButton } from '@photo/ui-fields';
import { ChartNoAxesColumnIcon } from 'lucide-react';

import { NOTATION_NAMES, NOTATIONS } from '../../../shared/lib/said-color';
import {
  SCOPE_VIEWS,
  setScopeLook,
  useScopeLook,
} from '../../../shared/model/stage/scope-look';

const ITEM = 'pointer-coarse:min-h-11';

/** What the box shows of the photo's colors, and how one is said in numbers. */
export function ScopeMenu() {
  const t = useT();
  const { view, near, notation } = useScopeLook();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <IconButton
            label={t('Scopes')}
            size="icon-xs"
            data-scope-menu
            className="absolute right-0 bottom-0 size-5 rounded-md text-muted-foreground hover:text-foreground pointer-coarse:size-11"
            icon={<ChartNoAxesColumnIcon className="size-3!" />}
          />
        }
      />
      <DropdownMenuContent align="end" className="w-52">
        <DropdownMenuRadioGroup
          value={view}
          onValueChange={(next) => setScopeLook({ view: next })}
        >
          {SCOPE_VIEWS.map((each) => (
            <DropdownMenuRadioItem
              key={each.view}
              value={each.view}
              closeOnClick
              data-scope-view={each.view}
              className={ITEM}
            >
              {t(each.name)}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem
          checked={near}
          disabled={view !== 'vectorscope'}
          onCheckedChange={(next) => setScopeLook({ near: next })}
          className={ITEM}
        >
          {t('Middle twice as large')}
        </DropdownMenuCheckboxItem>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>{t('Colors in numbers')}</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={notation}
            onValueChange={(next) => setScopeLook({ notation: next })}
          >
            {NOTATIONS.map((each) => (
              <DropdownMenuRadioItem
                key={each}
                value={each}
                closeOnClick
                data-notation={each}
                className={ITEM}
              >
                {NOTATION_NAMES[each]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
