import type { GroceryItem, Page } from '@bluetape/core/contracts';
import { commonItemNamed, commonNameFor } from '@bluetape/core/items';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAiPermission } from './aiPermission';
import { useSync, useWords } from './api';
import type { WorkItem } from './day';
import { inOtherLanguage, inWords, textsOf, type FamilyRow } from './familyText';
import { useOnPhone } from './onPhone/OnPhone';
import type { LanguageChoice } from './recipeLanguage';
import { plainText } from './text';

/** The language a text was written in, when that isn't known. */
const UNKNOWN = 'und';
const NO_WORDS: ReadonlyMap<string, string> = new Map();

function useReading<T extends FamilyRow>(rows: T[]) {
  const reader = useTranslation().i18n.language;
  // Without an account there is no AI to translate with.
  const onPhone = useOnPhone();
  const words = useWords(
    onPhone ? [] : rows.flatMap(textsOf).filter((text) => inOtherLanguage(text, reader)),
    reader,
  );
  return (row: T) => inWords(row, words ?? NO_WORDS);
}

/**
 * Work in the reader's own language, and whether to offer that: some of it isn't, and the person
 * has not yet said yes or no to AI.
 */
export function useReadDay(items: WorkItem[]) {
  const reader = useTranslation().i18n.language;
  const { answered } = useAiPermission();
  const read = useReadWork(items);
  const onPhone = useOnPhone();
  const offer =
    !onPhone &&
    answered === false &&
    items.some((row, index) =>
      isUntranslated({ kind: 'work', row }, { kind: 'work', row: read[index]! }, reader),
    );
  return { items: read, offer };
}

/** Work in the reader's own language, as far as it has been translated. */
export function useReadWork(items: WorkItem[]): WorkItem[] {
  const rows = items.map((row) => ({ kind: 'work' as const, row }));
  return rows.map(useReading(rows)).map(({ row }) => row);
}

/** Notes and house rules in the reader's own language, as far as they have been translated. */
export function useReadPages(pages: Page[]): Page[] {
  const rows = pages.map((row) => ({ kind: 'page' as const, row }));
  return rows.map(useReading(rows)).map(({ row }) => row);
}

/** What is on the shopping list, by its name for the reader. */
export interface ReadGrocery {
  item: GroceryItem;
  name: string;
  /** How it was written, when that is different. It is what stands on the shelf or the label. */
  original: string | null;
}

/** Common items have their names in the app. Only the others are translated. */
export function useReadGroceries(items: GroceryItem[]): ReadGrocery[] {
  const reader = useTranslation().i18n.language;
  const rows = items.map((row) => ({ kind: 'grocery' as const, row }));
  const read = useReading(rows.filter(({ row }) => !commonItemNamed(row.name)));
  return rows.map((entry) => {
    const item = entry.row;
    const written = plainText(item.name);
    const name =
      commonNameFor(item.name, item.nameLocale, reader) ?? plainText(read(entry).row.name);
    return { item, name, original: name === written ? null : written };
  });
}

/** The language a page is being read in, and what else there is. */
export interface ReadingLanguage {
  locale: string;
  /** Empty when there is nothing but the original. */
  choices: LanguageChoice[];
  pick: (locale: string) => void;
  menuOpen: boolean;
  setMenuOpen: (open: boolean) => void;
  /** Asks for AI first. Null when there is nothing left to translate, or AI is allowed already. */
  translate: (() => void) | null;
}

const isUntranslated = (written: FamilyRow, read: FamilyRow, reader: string) => {
  const shown = textsOf(read);
  return textsOf(written).some(
    (text, index) => inOtherLanguage(text, reader) && shown[index]?.text === text.text,
  );
};

/** One thing on a page of its own, where the reader can also see how it was written. */
function useReadOne<T extends FamilyRow>(row: T): { read: T; language: ReadingLanguage } {
  const reader = useTranslation().i18n.language;
  const { withAi } = useAiPermission();
  const allowed = useSync().data?.profile.aiConsent;
  const onPhone = useOnPhone();
  const [original, setOriginal] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const read = useReading([row])(row);

  const from = textsOf(row).find((text) => inOtherLanguage(text, reader))?.locale ?? UNKNOWN;
  const choices: LanguageChoice[] =
    read === row
      ? []
      : [
          { locale: from, kind: 'original' },
          { locale: reader, kind: 'translated' },
        ];
  // Someone else may already have had some of it translated.
  const canAsk = !onPhone && allowed === false && isUntranslated(row, read, reader);

  return {
    read: original ? row : read,
    language: {
      locale: original ? from : reader,
      choices,
      pick: (locale) => setOriginal(locale === from),
      menuOpen,
      setMenuOpen,
      translate: canAsk ? () => withAi(() => setOriginal(false)) : null,
    },
  };
}

export function useReadPage(page: Page) {
  const { read, language } = useReadOne({ kind: 'page', row: page });
  return { page: read.row, language };
}

export function useReadTask(item: WorkItem) {
  const { read, language } = useReadOne({ kind: 'work', row: item });
  return { item: read.row, language };
}
