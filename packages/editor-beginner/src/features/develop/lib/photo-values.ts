import {
  type DevelopGroup,
  type DevelopRow,
  developGroups,
  PROFILE_AMOUNT,
  specOf,
} from './groups';

/** A value of the photo's own panel, as it is found by its name. */
export type PhotoValue = {
  id: string;
  /** In English. */
  name: string;
  group: Pick<DevelopGroup, 'id' | 'label'>;
  /** The folds to open for it. */
  folds: readonly string[];
  /** What its control's id ends in; null: the group's own editor, or all of it. */
  control: string | null;
};

const controlOf = ({ toolId, key }: DevelopRow) =>
  `${toolId.slice('layer:'.length)}-${key}`;

/** Every value and every group of the panel, in its order. */
export const photoValues = (raw: boolean, inGray: boolean): PhotoValue[] =>
  developGroups(raw, inGray).flatMap((group) => {
    const { id, label } = group;
    const one = (row: DevelopRow, folds: string[]): PhotoValue[] => {
      const spec = specOf(row);
      return spec
        ? [
            {
              id: `${id}.${controlOf(row)}`,
              name: spec.label,
              group: { id, label },
              folds,
              control: controlOf(row),
            },
          ]
        : [];
    };
    return [
      { id, name: label, group: { id, label }, folds: [id], control: null },
      ...(group.Own || group.Many
        ? []
        : [
            ...(id === 'light' ? one(PROFILE_AMOUNT, [id]) : []),
            ...group.rows.flatMap((row) => [
              ...one(row, [id]),
              ...(row.more?.rows ?? []).flatMap((each) =>
                one(each, [id, row.more?.id ?? id]),
              ),
            ]),
          ]),
    ];
  });
