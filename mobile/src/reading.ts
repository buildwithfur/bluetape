import type { GroceryItem, Page } from '@bluetape/core/contracts';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useAiPermission } from './aiPermission';
import { useSync, useWords } from './api';
import type { WorkItem } from './day';
import { inOtherLanguage, inWords, textsOf, type FamilyRow } from './familyText';

const NO_WORDS: ReadonlyMap<string, string> = new Map();

function useReading<T extends FamilyRow>(rows: T[]) {
  const reader = useTranslation().i18n.language;
  const words = useWords(
    rows.flatMap(textsOf).filter((text) => inOtherLanguage(text, reader)),
    reader,
  );
  return (row: T) => inWords(row, words ?? NO_WORDS);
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

/** Shopping in the reader's own language, as far as it has been translated. */
export function useReadGroceries(items: GroceryItem[]): GroceryItem[] {
  const rows = items.map((row) => ({ kind: 'grocery' as const, row }));
  return rows.map(useReading(rows)).map(({ row }) => row);
}

export interface ReadingChoice {
  /** What the reader can switch to; null when there is only one version. */
  offers: 'translation' | 'original' | null;
  change: () => void;
}

/** One thing on a page of its own, where the reader can also see how it was written. */
function useReadOne<T extends FamilyRow>(row: T): { read: T; choice: ReadingChoice } {
  const reader = useTranslation().i18n.language;
  const { withAi } = useAiPermission();
  const allowed = useSync().data?.profile.aiConsent;
  const [original, setOriginal] = useState(false);
  const read = useReading([row])(row);
  const written = textsOf(row);
  const shown = textsOf(read);
  const isTranslated = read !== row;
  // Someone else may already have had some of it translated.
  const canAsk =
    allowed === false &&
    written.some((text, index) => inOtherLanguage(text, reader) && shown[index]?.text === text.text);

  return {
    read: original ? row : read,
    choice: {
      offers: canAsk || (isTranslated && original) ? 'translation' : isTranslated ? 'original' : null,
      change: () => (canAsk ? withAi(() => setOriginal(false)) : setOriginal(!original)),
    },
  };
}

export function useReadPage(page: Page) {
  const { read, choice } = useReadOne({ kind: 'page', row: page });
  return { page: read.row, choice };
}

export function useReadTask(item: WorkItem) {
  const { read, choice } = useReadOne({ kind: 'work', row: item });
  return { item: read.row, choice };
}
