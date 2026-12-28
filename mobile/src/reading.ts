import type { GroceryItem, Page } from '@bluetape/core/contracts';
import { useTranslation } from 'react-i18next';
import { useWords } from './api';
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
