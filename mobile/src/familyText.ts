import type { GroceryItem, Page } from '@bluetape/core/contracts';
import type { TranslationFieldRef } from '@bluetape/core/contracts/translations';
import type { WorkItem } from './day';
import { sameLanguage } from './recipeLanguage';
import { plainText } from './text';

/** One piece of text that someone in the family wrote. */
export interface FamilyText {
  ref: TranslationFieldRef;
  text: string;
  /** The language it was written in, when that is known. */
  locale: string | null;
}

export type FamilyRow =
  | { kind: 'work'; row: WorkItem }
  | { kind: 'page'; row: Page }
  | { kind: 'grocery'; row: GroceryItem };

export function textsOf({ kind, row }: FamilyRow): FamilyText[] {
  const texts = (() => {
    switch (kind) {
      case 'work': {
        const title = { text: row.storedTitle, locale: row.titleLocale };
        const note = { text: row.note, locale: row.noteLocale };
        return row.kind === 'task'
          ? [
              { ref: { entityType: 'task', entityId: row.id, field: 'title' }, ...title },
              { ref: { entityType: 'task', entityId: row.id, field: 'note' }, ...note },
            ]
          : [
              { ref: { entityType: 'routine', entityId: row.id, field: 'title' }, ...title },
              { ref: { entityType: 'routine', entityId: row.id, field: 'description' }, ...note },
            ];
      }
      case 'page':
        return (['title', 'content', 'location'] as const).map((field) => ({
          ref: { entityType: 'page', entityId: row.id, field },
          text: row[field],
          locale: row[`${field}Locale`],
        }));
      case 'grocery':
        return [
          {
            ref: { entityType: 'groceryItem', entityId: row.id, field: 'name' },
            text: row.name,
            locale: row.nameLocale,
          },
        ];
    }
  })() as Array<{ ref: TranslationFieldRef; text: string | null; locale: string | null }>;
  return texts.flatMap(({ text, ...rest }) => (text?.trim() ? [{ ...rest, text }] : []));
}

/** Text without letters, such as a phone number, reads the same in every language. */
export const inOtherLanguage = ({ text, locale }: FamilyText, reader: string): boolean =>
  !sameLanguage(locale, reader) && /\p{L}/u.test(text);

/** Names a text as it is written now, so a translation of an older version is never shown for it. */
export function textKey({ ref, text }: FamilyText): string {
  let hash = 0;
  for (let index = 0; index < text.length; index += 1) {
    hash = (Math.imul(hash, 31) + text.charCodeAt(index)) | 0;
  }
  return `${ref.entityId}:${ref.field}:${text.length}:${hash}`;
}

/** The row with the texts that have been translated. The others stay as they were written. */
export function inWords<T extends FamilyRow>(entry: T, words: ReadonlyMap<string, string>): T {
  const changed = Object.fromEntries(
    textsOf(entry).flatMap((text) => {
      const translated = words.get(textKey(text));
      return translated === undefined ? [] : [[text.ref.field, translated]];
    }),
  );
  if (Object.keys(changed).length === 0) return entry;
  if (entry.kind !== 'work') return { ...entry, row: { ...entry.row, ...changed } };
  const storedTitle = changed.title ?? entry.row.storedTitle;
  return {
    ...entry,
    row: {
      ...entry.row,
      storedTitle,
      title: plainText(storedTitle),
      note: changed.note ?? changed.description ?? entry.row.note,
    },
  };
}
